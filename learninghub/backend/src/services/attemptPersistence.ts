import type { Prisma } from '@prisma/client'

/** Lock before reading answers. Under READ COMMITTED the following read sees the last writer. */
export async function lockAttempt(
  tx: Prisma.TransactionClient,
  userId: string,
  testId: string,
  attemptId?: string
) {
  const id = attemptId ?? null
  const [row] = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM test_results
    WHERE "userId" = ${userId} AND "testId" = ${testId}
      AND (id = ${id}::text OR (${id}::text IS NULL AND status = 'IN_PROGRESS'))
    ORDER BY "attemptNumber" DESC LIMIT 1 FOR UPDATE
  `
  return row?.id
}

export interface AttemptAnswerWrite {
  questionId: string
  selectedOptions: string[]
  textAnswer: string | null
  isCorrect?: boolean | null
  marksObtained?: number | null
  timeSpent?: number
  aiFeedback?: string | null
  confidence?: string | null
}

/** One parameterized statement per batch, preserving existing answer IDs and creation times.
 * Call only with server-filtered question IDs after locking the active attempt.
 */
export async function writeAttemptAnswers(
  tx: Prisma.TransactionClient,
  attemptId: string,
  rows: AttemptAnswerWrite[]
) {
  if (!rows.length) return
  await tx.$executeRaw`
    INSERT INTO test_attempt_answers
      (id, "testResultId", "questionId", "selectedOptions", "textAnswer", "isCorrect",
       "marksObtained", "timeSpent", "aiFeedback", confidence, "updatedAt")
    SELECT gen_random_uuid()::text, ${attemptId}, a."questionId", a."selectedOptions",
      a."textAnswer", a."isCorrect", a."marksObtained", COALESCE(a."timeSpent", 0),
      a."aiFeedback", a.confidence, CURRENT_TIMESTAMP
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS a(
      "questionId" text, "selectedOptions" text[], "textAnswer" text, "isCorrect" boolean,
      "marksObtained" double precision, "timeSpent" integer, "aiFeedback" text, confidence text
    )
    ORDER BY a."questionId"
    ON CONFLICT ("testResultId", "questionId") DO UPDATE SET
      "selectedOptions" = EXCLUDED."selectedOptions", "textAnswer" = EXCLUDED."textAnswer",
      "isCorrect" = EXCLUDED."isCorrect", "marksObtained" = EXCLUDED."marksObtained",
      "timeSpent" = EXCLUDED."timeSpent", "aiFeedback" = EXCLUDED."aiFeedback",
      confidence = EXCLUDED.confidence, "updatedAt" = EXCLUDED."updatedAt"
  `
}
