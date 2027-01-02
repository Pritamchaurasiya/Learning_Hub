import { MANUAL_REVIEW, PENDING_GRADE } from './assessmentPolicy'
import { Prisma } from '@prisma/client'
import { prisma } from '../prismaClient'

// Keep the scope identical for the plan and the drill. Only the latest answered
// attempt counts. A subsequent correct answer retires an earlier mistake.
function scope(userId: string, examId?: string, questionId?: string) {
  return Prisma.sql`
    WITH attempts AS (
      SELECT r.id, r."testId", r.status, r."startedAt", r."completedAt", r."attemptNumber",
             r.passed, r.percentage, r."adaptiveState", t.title, t."timeLimit", t.mode
        FROM test_results r JOIN tests t ON t.id = r."testId"
       WHERE r."userId" = ${userId} AND t."deletedAt" IS NULL AND t."isPublished"
         ${examId ? Prisma.sql`AND t."examId" = ${examId}` : Prisma.empty}
         ${questionId ? Prisma.sql`AND t.id = (SELECT "testId" FROM questions WHERE id = ${questionId})` : Prisma.empty}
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
  testsGraded: number
  testsPending: number
  testsPassed: number
  dueCount: number
  nextDue: Date | null
  dueWithinDay: number
  dueLaterThisWeek: number
  recentTests: {
    id: string
    title: string
    score: number | null
    passed: boolean | null
    gradingStatus: 'pending' | 'review' | null
  }[]
  resume: { id: string; attemptId: string; title: string; answered: number; total: number } | null
  lesson: {
    id: string
    title: string
    saved: boolean
    progress: number
    nextPracticeId: string | null
  } | null
}

export async function getStudyPlan(userId: string, examId?: string) {
  // A single snapshot, five scorecards, one resume link and one lesson. No
  // question bodies or attempt history cross the network for dashboard stats.
  const [plan] = await prisma.$queryRaw<Plan[]>`
    ${scope(userId, examId)}, waiting AS (
      SELECT a."testResultId", CASE WHEN bool_or(a."aiFeedback"=${PENDING_GRADE}) THEN 'pending' ELSE 'review' END AS "gradingStatus"
        FROM graded g JOIN test_attempt_answers a ON a."testResultId" = g.id
       WHERE a."isCorrect" IS NULL AND a."aiFeedback" IN (${PENDING_GRADE},${MANUAL_REVIEW})
       GROUP BY a."testResultId"
    ), results AS (
      SELECT g.*, w."gradingStatus" FROM graded g LEFT JOIN waiting w ON w."testResultId" = g.id
    ), recent AS (
      SELECT id, title, "gradingStatus", "completedAt",
             CASE WHEN "gradingStatus" IS NULL THEN round(percentage::numeric, 1) END AS score,
             CASE WHEN "gradingStatus" IS NULL THEN passed END AS passed FROM results
      ORDER BY "completedAt" DESC, id DESC LIMIT 5
    ), active AS (
      SELECT * FROM attempts WHERE status = 'IN_PROGRESS' AND mode <> 'CONTEST'
        AND ("timeLimit" <= 0 OR "startedAt" + "timeLimit" * interval '1 minute' > timezone('UTC',now()))
      ORDER BY "startedAt" DESC, id DESC LIMIT 1
    ), review_counts AS (
      SELECT (count(*) FILTER (WHERE due <= clock))::int AS "dueCount",
             min(due) FILTER (WHERE due > clock) AS "nextDue",
             (count(*) FILTER (WHERE due > clock AND due <= clock + interval '1 day'))::int AS "dueWithinDay",
             (count(*) FILTER (WHERE due > clock + interval '1 day' AND due <= clock + interval '7 days'))::int AS "dueLaterThisWeek"
        FROM pending CROSS JOIN (SELECT timezone('UTC', now()) AS clock) snapshot
    ), practiced AS (
      SELECT DISTINCT "testId" FROM graded
    ), lesson AS (
      SELECT i.id, i.title, s."itemId" IS NOT NULL AS saved, COALESCE(l.progress, 0) AS progress,
             CASE WHEN l.progress = 100 AND g."testId" IS NULL THEN t.id END AS "nextPracticeId"
        FROM study_items i JOIN exams e ON e.id = i."examId"
        LEFT JOIN study_saves s ON s."itemId" = i.id AND s."userId" = ${userId}
        LEFT JOIN lesson_states l ON l."itemId" = i.id AND l."userId" = ${userId}
        LEFT JOIN practiced g ON g."testId" = i."practiceId"
        LEFT JOIN tests t ON t.id = i."practiceId" AND t."examId" = i."examId"
          AND t."isPublished" AND t."deletedAt" IS NULL AND t.mode <> 'CONTEST'
       WHERE i.kind = 'lesson' AND NOT i.archived AND i."publishedAt" <= timezone('UTC',now())
         AND e."isActive" AND e."deletedAt" IS NULL
         ${examId ? Prisma.sql`AND i."examId" = ${examId}` : Prisma.empty}
       -- Prefer the next unfinished step, then unread lessons, then revision.
       ORDER BY CASE
                  WHEN g."testId" IS NOT NULL THEN 3
                  WHEN l.progress = 100 AND t.id IS NULL THEN 2
                  WHEN l.progress > 0 THEN 0
                  ELSE 1
                END,
                CASE WHEN l.progress > 0 THEN l."updatedAt" END DESC NULLS LAST,
                s."savedAt" DESC NULLS LAST, i."publishedAt" DESC, i.id LIMIT 1
    )
    SELECT count(*)::int AS "testsAttempted",
           (count(*) FILTER (WHERE "gradingStatus" IS NULL AND passed))::int AS "testsPassed",
           (count(*) FILTER (WHERE "gradingStatus" IS NULL))::int AS "testsGraded",
           (count(*) FILTER (WHERE "gradingStatus" = 'pending'))::int AS "testsPending",
           (SELECT "dueCount" FROM review_counts) AS "dueCount",
           (SELECT "nextDue" FROM review_counts) AS "nextDue",
           (SELECT "dueWithinDay" FROM review_counts) AS "dueWithinDay",
           (SELECT "dueLaterThisWeek" FROM review_counts) AS "dueLaterThisWeek",
           COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'completedAt' ORDER BY r."completedAt" DESC,r.id DESC) FROM recent r),'[]') AS "recentTests",
           (SELECT jsonb_build_object('id', x."testId", 'attemptId', x.id, 'title', x.title,
             'total',CASE WHEN jsonb_typeof(x."adaptiveState"->'poolSize') = 'number'
                THEN least(15, GREATEST(0, (x."adaptiveState"->>'poolSize')::int))
                ELSE (SELECT count(*) FROM questions WHERE "testId" = x."testId") END,
             'answered',CASE WHEN jsonb_typeof(x."adaptiveState"->'confirmed') = 'array'
                THEN jsonb_array_length(x."adaptiveState"->'confirmed')
                ELSE (SELECT count(*) FROM test_attempt_answers WHERE "testResultId" = x.id
                AND (cardinality("selectedOptions") > 0 OR length(trim("textAnswer")) > 0)) END) FROM active x) AS resume,
           (SELECT to_jsonb(l) FROM lesson l) AS lesson FROM results`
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
