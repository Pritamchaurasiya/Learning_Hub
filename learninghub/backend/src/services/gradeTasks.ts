import { Prisma } from '@prisma/client'
import { prisma } from '../prismaClient'
import { MANUAL_REVIEW, PENDING_GRADE } from './assessmentPolicy'

export const MAX_GRADE_ATTEMPTS = 3
export const GRADE_BATCH_SIZE = 2

type WrittenQuestion = { id: string; text: string; points: number }
export type GradeLease = {
  answerId: string
  leaseId: string
  attempts: number
  prompt: string
  points: number
  passingScore: number
  userId: string
  testId: string
  testResultId: string
  questionId: string
}

// Called after the bulk answer upsert, in the very same submission transaction.
// Keep one copy of the original marking instructions, never copy the learner's text.
export async function recordGradeTasks(
  tx: Prisma.TransactionClient,
  resultId: string,
  passingScore: number,
  questions: WrittenQuestion[]
) {
  if (!questions.length) return
  const rows = questions.map(({ id, text, points }) => ({ id, text, points }))
  const inserted = await tx.$executeRaw`
    INSERT INTO subjective_grade_tasks ("answerId", prompt, points, "passingScore")
    SELECT a.id, q.text, q.points, ${passingScore}
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS q(id text, text text, points integer)
    JOIN test_attempt_answers a ON a."testResultId"=${resultId} AND a."questionId"=q.id
    WHERE a."isCorrect" IS NULL AND a."aiFeedback"=${PENDING_GRADE}
      AND length(btrim(a."textAnswer")) > 0`
  if (inserted !== rows.length) throw new Error('Incomplete subjective grading tasks')
}

// PostgreSQL supplies both the lease clock and the ownership token. No connection
// or row lock is held across a model call. An explicit retry can restart review work.
export async function claimGradeTasks(answerId?: string): Promise<GradeLease[]> {
  const filter = answerId
    ? Prisma.sql`g."answerId"=${answerId} AND (g."leaseId" IS NULL OR g."availableAt" <= timezone('UTC', now()))`
    : Prisma.sql`g."availableAt" <= timezone('UTC', now())`
  return prisma.$transaction(
    tx => tx.$queryRaw<GradeLease[]>`
    WITH due AS (
      SELECT g."answerId" FROM subjective_grade_tasks g WHERE ${filter}
      ORDER BY g."availableAt", g."answerId"
      LIMIT ${GRADE_BATCH_SIZE} FOR UPDATE SKIP LOCKED
    ), claimed AS (
      UPDATE subjective_grade_tasks g SET
        "leaseId" = gen_random_uuid()::text,
        "availableAt" = timezone('UTC', now()) + interval '90 seconds',
        attempts = CASE WHEN g."availableAt" IS NULL THEN 1 ELSE g.attempts + 1 END
      FROM due WHERE g."answerId" = due."answerId"
      RETURNING g.*
    )
    SELECT c.*, a."testResultId", a."questionId", r."testId", r."userId"
    FROM claimed c JOIN test_attempt_answers a ON a.id=c."answerId"
    JOIN test_results r ON r.id=a."testResultId"`
  )
}

// Infrastructure failures back off. Model failures already exhausted the provider's
// retry budget, so keep those for explicit review. A stale lease cannot touch a successor.
export async function releaseGradeTask(lease: GradeLease, forReview: boolean) {
  const { answerId, leaseId, attempts } = lease
  if (!forReview && attempts < MAX_GRADE_ATTEMPTS) {
    const seconds = 15 * 2 ** (attempts - 1)
    const released = await prisma.$executeRaw`
      UPDATE subjective_grade_tasks SET "leaseId"=NULL,
        "availableAt"=timezone('UTC', now()) + make_interval(secs => ${seconds}::double precision)
      WHERE "answerId"=${answerId} AND "leaseId"=${leaseId}`
    return released ? 'retry' : 'superseded'
  }
  return prisma.$transaction(async tx => {
    const released = await tx.subjectiveGradeTask.updateMany({
      where: { answerId, leaseId },
      data: { leaseId: null, availableAt: null },
    })
    if (!released.count) return 'superseded'
    await tx.testAttemptAnswer.updateMany({
      where: { id: answerId, isCorrect: null, aiFeedback: PENDING_GRADE },
      data: { aiFeedback: MANUAL_REVIEW },
    })
    return 'review'
  })
}
