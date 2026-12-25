import { Prisma } from '@prisma/client'
import { prisma } from '../prismaClient'
import { MANUAL_REVIEW, PENDING_GRADE } from './assessmentPolicy'
import type { TestRecommendation } from './RecommendationService'

type Candidate = Omit<TestRecommendation, 'reason' | 'matchScore'>

// Scope evidence to the selected exam. A learner-wide topic total cannot
// distinguish two exams with the same topic name.
export async function rankPractice(
  userId: string,
  examId: string | undefined,
  limit: number
): Promise<TestRecommendation[]> {
  const scope = examId ? Prisma.sql`AND t."examId"=${examId}` : Prisma.empty
  const candidates = await prisma.$queryRaw<Candidate[]>`
    WITH papers AS (
      SELECT t.id,t.title,t.mode,t.difficulty,t."maxAttempts",t."timeLimit"
      FROM tests t LEFT JOIN exams e ON e.id=t."examId"
      WHERE t."isPublished" AND t."deletedAt" IS NULL ${scope}
        AND (t."examId" IS NULL OR (e."isActive" AND e."deletedAt" IS NULL))
        AND t.mode NOT IN ('CONTEST','FLASHCARD')
    ), attempts AS (
      SELECT r.id,r."testId",r."attemptNumber",r.status,r."completedAt"
      FROM test_results r JOIN papers p ON p.id=r."testId" WHERE r."userId"=${userId}
    ), eligible AS (
      SELECT p.*,coalesce(r.latest,0)=0 AS fresh
      FROM papers p LEFT JOIN (
        SELECT "testId",max("attemptNumber") AS latest,bool_or(status='IN_PROGRESS') AS active
        FROM attempts GROUP BY "testId"
      ) r ON r."testId"=p.id
      WHERE NOT coalesce(r.active,false) AND coalesce(r.latest,0)<p."maxAttempts"
    ), evidence AS (
      SELECT coalesce(nullif(trim(t.name),''),nullif(trim(q.tags[1]),'')) AS topic,
        a."isCorrect" AS correct
      FROM attempts r JOIN test_attempt_answers a ON a."testResultId"=r.id
      JOIN questions q ON q.id=a."questionId" AND q."testId"=r."testId"
      LEFT JOIN topics t ON t.id=q."topicId" AND t."deletedAt" IS NULL
      WHERE r.status IN ('COMPLETED','TIMEOUT') AND r."completedAt" IS NOT NULL
        AND a."isCorrect" IS NOT NULL
        AND (cardinality(a."selectedOptions")>0 OR length(trim(a."textAnswer"))>0)
        AND NOT EXISTS(SELECT 1 FROM test_attempt_answers u WHERE u."testResultId"=r.id
          AND u."isCorrect" IS NULL AND u."aiFeedback" IN (${PENDING_GRADE},${MANUAL_REVIEW}))
    ), weak AS (
      SELECT lower(topic) AS key,min(topic) AS topic,count(*)::int AS attempts,
        count(*) FILTER (WHERE correct)::int AS correct,
        1-avg(correct::int) AS deficit
      FROM evidence WHERE topic IS NOT NULL GROUP BY lower(topic)
      HAVING count(*)>=3 AND avg(correct::int)<0.60
    ), items AS (
      SELECT q.id,q."testId",q.tags,lower(nullif(trim(t.name),'')) AS canonical
      FROM eligible p JOIN questions q ON q."testId"=p.id
      LEFT JOIN topics t ON t.id=q."topicId" AND t."deletedAt" IS NULL
      WHERE (p.mode<>'ADAPTIVE' AND p.difficulty<>'ADAPTIVE') OR
        (q.type IN ('MCQ','MSQ','NUMERICAL') AND EXISTS (
          SELECT 1 FROM options o WHERE o."questionId"=q.id AND o."isCorrect"))
    ), matches AS (
      -- A multi-tag question contributes once, to its largest measured deficit.
      SELECT DISTINCT ON (i.id) i.id,w.topic,w.attempts,w.correct,w.deficit
      FROM items i CROSS JOIN LATERAL unnest(CASE WHEN i.canonical IS NOT NULL
        THEN ARRAY[i.canonical] ELSE i.tags END) tag
      JOIN weak w ON w.key=lower(trim(tag))
      ORDER BY i.id,w.deficit DESC,w.key
    ), ranked AS (
      SELECT i."testId",count(*)::int AS n,count(m.id)::int AS matched,
        coalesce(sum(m.deficit),0)/count(*) AS relevance,
        (array_agg(json_build_object('topic',m.topic,'attempts',m.attempts,'correct',m.correct)
           ORDER BY m.deficit DESC,m.topic) FILTER (WHERE m.id IS NOT NULL))[1] AS evidence
      FROM items i LEFT JOIN matches m ON m.id=i.id GROUP BY i."testId"
    )
    SELECT p.id AS "testId",p.title AS "testTitle",p.difficulty::text,
      CASE WHEN p.difficulty='ADAPTIVE' THEN 'ADAPTIVE' ELSE p.mode::text END AS mode,
      p."timeLimit" AS "estimatedTime",r.n AS "questionCount",
      r.matched AS "matchingQuestionCount",r.evidence
    FROM ranked r JOIN eligible p ON p.id=r."testId"
    ORDER BY r.relevance DESC,r.matched DESC,p.fresh DESC,
      CASE p.difficulty WHEN 'EASY' THEN 0 WHEN 'HARD' THEN 2 ELSE 1 END,
      (p.mode='PRACTICE') DESC,r.n,p.id LIMIT ${limit}`
  return candidates.map(row => ({
    ...row,
    matchScore: Math.round((100 * row.matchingQuestionCount) / row.questionCount),
    reason: row.evidence
      ? `Practise ${row.evidence.topic}. You answered ${row.evidence.correct} of ${row.evidence.attempts} correctly.`
      : row.difficulty === 'EASY'
        ? 'Start with an easier set to build confidence.'
        : 'Try this set to find topics worth reviewing.',
  }))
}
