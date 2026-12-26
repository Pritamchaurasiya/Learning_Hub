import { Prisma } from '@prisma/client'
import { growthEngineService } from './GrowthEngineService'
import { topicPerformanceService } from './TopicPerformanceService'
import logger from '../utils/logger'

// The same evidence powers the recent history and the cumulative learner profile.
// Use the topic name as the key, as in TopicPerformanceService and practice sessions.
function topicTotals(userId: string, ids: string[]) {
  return Prisma.sql`
    SELECT topic, max(subject) AS subject, count(*)::int AS attempts,
           (count(*) FILTER (WHERE correct))::int AS correct,
           avg(seconds) AS seconds, max(completed) AS completed
      FROM (
        SELECT COALESCE(NULLIF(trim(t.name),''), NULLIF(trim(q.tags[1]),'')) AS topic,
               s.name AS subject, a."isCorrect" AS correct, a."timeSpent" AS seconds,
               r."completedAt" AS completed
          FROM test_results r
          JOIN test_attempt_answers a ON a."testResultId" = r.id
          JOIN questions q ON q.id = a."questionId" AND q."testId" = r."testId"
          LEFT JOIN topics t ON t.id = q."topicId"
          LEFT JOIN subjects s ON s.id = t."subjectId"
         WHERE r."userId" = ${userId} AND r.id IN (${Prisma.join(ids)})
           AND r.status IN ('COMPLETED','TIMEOUT') AND r."completedAt" IS NOT NULL
           AND a."isCorrect" IS NOT NULL
           AND (cardinality(a."selectedOptions") > 0 OR length(trim(a."textAnswer")) > 0)
      ) evidence
     WHERE topic IS NOT NULL GROUP BY topic`
}

export async function recentTopics(
  tx: Prisma.TransactionClient,
  userId: string,
  finalIds: string[]
) {
  if (!finalIds.length) return []
  return tx.$queryRaw<{ topic: string; attempts: number; correct: number }[]>`
    SELECT topic, attempts, correct FROM (${topicTotals(userId, finalIds.slice(0, 30))}) totals
    ORDER BY attempts DESC, topic LIMIT 12`
}

const strength = Prisma.sql`CASE WHEN n < 3 THEN 'developing' WHEN pct >= 80 THEN 'mastered'
  WHEN pct >= 60 THEN 'proficient' WHEN pct >= 40 THEN 'developing' ELSE 'weak' END`

// Call exactly once under the attempt lock, on the transition to a final score.
// Order topic writes consistently across concurrent attempts by the same learner.
export async function finalizeAssessment(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
  { passed, score, totalPoints }: { passed: boolean; score: number; totalPoints: number }
) {
  if (passed && (await growthEngineService.awardXP(userId, 'test_passed', tx)) === null)
    throw new Error('Could not apply passing reward')
  if (
    score === totalPoints &&
    totalPoints > 0 &&
    (await growthEngineService.awardXP(userId, 'perfect_score', tx)) === null
  )
    throw new Error('Could not apply perfect score reward')
  await tx.$executeRaw`
    WITH totals AS (${topicTotals(userId, [id])})
    INSERT INTO topic_performances AS prior
      (id,"userId","topicId","topicName","subjectName","totalAttempts","correctAnswers",accuracy,
       "avgTimeSeconds","strengthLevel","lastAttemptAt","updatedAt")
    SELECT gen_random_uuid()::text, ${userId}, topic, topic, subject, n, correct, pct,
           seconds, ${strength}, completed, CURRENT_TIMESTAMP
      FROM (SELECT *, attempts AS n, round(100.0 * correct / attempts, 2) AS pct FROM totals) initial
     ORDER BY topic
    ON CONFLICT ("userId","topicId") DO UPDATE SET
      ("totalAttempts","correctAnswers",accuracy,"avgTimeSeconds","strengthLevel") = (
        SELECT n, c, pct, seconds, ${strength}
          FROM (SELECT *, round(100.0 * c / n, 2) AS pct, elapsed / n AS seconds
                  FROM (SELECT prior."totalAttempts" + EXCLUDED."totalAttempts" AS n,
                               prior."correctAnswers" + EXCLUDED."correctAnswers" AS c,
                               prior."avgTimeSeconds" * prior."totalAttempts" +
                               EXCLUDED."avgTimeSeconds" * EXCLUDED."totalAttempts" AS elapsed
                       ) sums
               ) combined
      ),
      "topicName" = EXCLUDED."topicName",
      "subjectName" = COALESCE(EXCLUDED."subjectName",prior."subjectName"),
      "lastAttemptAt" = greatest(prior."lastAttemptAt",EXCLUDED."lastAttemptAt"),
      "updatedAt" = CURRENT_TIMESTAMP`
}

export async function invalidateProgress(userId: string) {
  try {
    await topicPerformanceService.invalidateCache(userId)
  } catch (error) {
    logger.warn('Failed to refresh learner progress cache', { error })
  }
}
