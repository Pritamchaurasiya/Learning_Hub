import { Prisma } from '@prisma/client'
import { prisma } from '../prismaClient'

// Keep the scope identical for the plan and the drill. Only the latest answered
// attempt counts. A subsequent correct answer retires an earlier mistake.
function scope(userId: string, examId?: string, questionId?: string) {
  return Prisma.sql`
    WITH attempts AS (
      SELECT r.id, r."testId", r.status, r."startedAt", r."completedAt", r."attemptNumber",
             r.passed, r.percentage, t.title, t."timeLimit", t.mode
        FROM test_results r JOIN tests t ON t.id = r."testId"
       WHERE r."userId" = ${userId} AND t."deletedAt" IS NULL AND t."isPublished"
         ${examId ? Prisma.sql`AND t."examId" = ${examId}` : Prisma.empty}
    ), graded AS (
      SELECT * FROM attempts WHERE status IN ('COMPLETED','TIMEOUT') AND "completedAt" IS NOT NULL
    ), latest AS (
      SELECT DISTINCT ON (a."questionId") a.id, a."questionId", a."isCorrect", r."completedAt", r."testId"
        FROM graded r JOIN test_attempt_answers a ON a."testResultId" = r.id
       WHERE cardinality(a."selectedOptions") > 0 AND a."isCorrect" IS NOT NULL
         ${questionId ? Prisma.sql`AND a."questionId" = ${questionId}` : Prisma.empty}
       ORDER BY a."questionId", r."completedAt" DESC, r."attemptNumber" DESC, r.id DESC
    ), pending AS (
      SELECT a.id, a."questionId", a."testId", COALESCE(s.stage,0) AS stage,
             COALESCE(s.revision,0) AS revision, COALESCE(s."dueAt",a."completedAt") AS due
        FROM latest a JOIN questions q ON q.id = a."questionId" AND q."testId" = a."testId"
        LEFT JOIN study_reviews s ON s."answerId" = a.id
       WHERE NOT a."isCorrect" AND q.type IN ('MCQ','MSQ')
         AND (s."answerId" IS NULL OR s."dueAt" IS NOT NULL)
         AND NOT EXISTS (SELECT 1 FROM attempts x WHERE x.status = 'IN_PROGRESS' AND x."testId" = a."testId"
              AND (x."timeLimit" <= 0 OR x."startedAt" + x."timeLimit" * interval '1 minute' > timezone('UTC',now())))
         AND EXISTS (SELECT 1 FROM options o WHERE o."questionId" = q.id AND o."isCorrect")
    )`
}

type Plan = {
  testsAttempted: number
  testsPassed: number
  dueCount: number
  nextDue: Date | null
  recentTests: { id: string; title: string; score: number; passed: boolean }[]
  resume: { id: string; attemptId: string; title: string; answered: number; total: number } | null
  lesson: { id: string; title: string; saved: boolean } | null
}

export async function getStudyPlan(userId: string, examId?: string) {
  // A single snapshot, five scorecards, one resume link and one lesson. No
  // question bodies or attempt history cross the network for dashboard stats.
  const [plan] = await prisma.$queryRaw<Plan[]>`
    ${scope(userId, examId)}, recent AS (
      SELECT id, title, round(percentage::numeric, 1) AS score, passed, "completedAt" FROM graded
      ORDER BY "completedAt" DESC, id DESC LIMIT 5
    ), active AS (
      SELECT * FROM attempts WHERE status = 'IN_PROGRESS' AND mode <> 'CONTEST'
        AND ("timeLimit" <= 0 OR "startedAt" + "timeLimit" * interval '1 minute' > timezone('UTC',now()))
      ORDER BY "startedAt" DESC, id DESC LIMIT 1
    ), lesson AS (
      SELECT i.id, i.title, s."itemId" IS NOT NULL AS saved
        FROM study_items i JOIN exams e ON e.id = i."examId"
        LEFT JOIN lesson_states ls ON ls."itemId" = i.id AND ls."userId" = ${userId}
        LEFT JOIN study_saves s ON s."itemId" = i.id AND s."userId" = ${userId}
       WHERE i.kind = 'lesson' AND NOT i.archived AND i."publishedAt" <= timezone('UTC',now())
         AND e."isActive" AND e."deletedAt" IS NULL
         ${examId ? Prisma.sql`AND i."examId" = ${examId}` : Prisma.empty}
       ORDER BY COALESCE(ls.progress,0) = 100, EXISTS (SELECT 1 FROM graded g WHERE g."testId" = i."practiceId"),
                s."savedAt" DESC NULLS LAST, i."publishedAt" DESC, i.id LIMIT 1
    )
    SELECT count(*)::int AS "testsAttempted", (count(*) FILTER (WHERE passed))::int AS "testsPassed",
           (SELECT count(*)::int FROM pending WHERE due <= timezone('UTC',now())) AS "dueCount",
           (SELECT min(due) FROM pending WHERE due > timezone('UTC',now())) AS "nextDue",
           COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'completedAt' ORDER BY r."completedAt" DESC,r.id DESC) FROM recent r),'[]') AS "recentTests",
           (SELECT jsonb_build_object('id', x."testId", 'attemptId', x.id, 'title', x.title,
             'total',(SELECT count(*) FROM questions WHERE "testId" = x."testId"),
             'answered',(SELECT count(*) FROM test_attempt_answers WHERE "testResultId" = x.id
               AND (cardinality("selectedOptions") > 0 OR length(trim("textAnswer")) > 0))) FROM active x) AS resume,
           (SELECT to_jsonb(l) FROM lesson l) AS lesson FROM graded`
  return plan
}

export async function getReviewBatch(userId: string, examId?: string) {
  return prisma.$queryRaw`
    ${scope(userId, examId)}, batch AS (
      SELECT * FROM pending WHERE due <= timezone('UTC',now()) ORDER BY due, id LIMIT 5
    )
    SELECT b.id, b.revision, b."questionId", q.text, q.type::text AS type, t.title,
      (SELECT jsonb_agg(jsonb_build_object('id',o.id,'text',o.text) ORDER BY o."order", o.id)
         FROM options o WHERE o."questionId" = q.id) AS options
    FROM batch b JOIN questions q ON q.id = b."questionId" JOIN tests t ON t.id = b."testId"
    ORDER BY b.due, b.id`
}

type Review = { id: string; questionId: string; revision: number; selected: string[] }
type Key = {
  stage: number
  type: string
  explanation: string | null
  options: { id: string; text: string; isCorrect: boolean }[]
}

// Relative to the last successful review. A lapse restarts the sequence after a short break.
const delays = [1, 3, 7].map(days => days * 86400000)

export async function checkReview(userId: string, input: Review) {
  const { id, questionId, revision, selected } = input
  const [row] = await prisma.$queryRaw<Key[]>`
    ${scope(userId, undefined, questionId)}
    SELECT p.stage, q.type::text AS type, q.explanation,
      (SELECT jsonb_agg(jsonb_build_object('id',o.id,'text',o.text,'isCorrect',o."isCorrect") ORDER BY o."order", o.id)
         FROM options o WHERE o."questionId" = q.id) AS options
    FROM pending p JOIN questions q ON q.id = p."questionId"
    WHERE p.id = ${id} AND p.revision = ${revision} AND p.due <= timezone('UTC',now())`
  if (!row) return { status: 'stale' } as const
  const choices = new Set(selected)
  const valid = new Set(row.options.map(option => option.id))
  if (
    choices.size !== selected.length ||
    selected.some(choice => !valid.has(choice)) ||
    (row.type === 'MCQ' && choices.size !== 1)
  )
    return { status: 'invalid' } as const

  const answers = row.options.filter(o => o.isCorrect)
  const correct = answers.length === choices.size && answers.every(o => choices.has(o.id))
  const stage = correct ? row.stage + 1 : 0
  const delay = correct ? delays[row.stage] : 600000
  const dueAt = delay === undefined ? null : new Date(Date.now() + delay)

  // A second tab or retried POST may have read the same revision. Only one
  // write can advance it. Never update the actual attempt or awarded score.
  const changed = await prisma.$executeRaw`
    INSERT INTO study_reviews ("answerId",stage,revision,"dueAt")
    VALUES (${id}, ${stage}, ${revision + 1}, ${dueAt})
    ON CONFLICT ("answerId") DO UPDATE
      SET stage = EXCLUDED.stage, revision = EXCLUDED.revision, "dueAt" = EXCLUDED."dueAt"
    WHERE study_reviews.revision = ${revision}`
  if (!changed) return { status: 'stale' } as const
  return {
    status: 'saved',
    correct,
    dueAt,
    answers: answers.map(o => o.text),
    explanation: row.explanation,
  } as const
}
