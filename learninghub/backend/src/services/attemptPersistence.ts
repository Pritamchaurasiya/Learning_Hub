import type { Prisma } from '@prisma/client'
import { hasSubmittedAnswer, normalizeAnswerIds, answersMatch } from '../utils/testsHelper'

type Answers = Record<string, string | string[]>
type DraftRow = Pick<AttemptAnswerWrite, 'questionId' | 'selectedOptions' | 'textAnswer'>

// Never send grading fields or other attempts in a reconciliation response.
export function draftSnapshot(id: string, revision: number, rows: DraftRow[]) {
  const answers: Answers = {}
  for (const row of rows) {
    const value =
      row.textAnswer ??
      (row.selectedOptions.length === 1 ? row.selectedOptions[0] : row.selectedOptions)
    if (hasSubmittedAnswer(value)) answers[row.questionId] = value
  }
  return { attempt_id: id, draft_revision: revision, answers }
}

/**
 * The server, not the browser, decides which answers survive a section lock.
 * A locked unanswered question must remain unanswered even if a stale client
 * submits a new value after the lock was committed.
 */
export function preserveLockedSectionAnswers(
  submitted: Answers,
  questions: Array<{ id: string; sectionId: string | null }>,
  savedRows: DraftRow[],
  lockedSectionIds: string[]
): Answers {
  const answers = { ...submitted }
  const locked = new Set(lockedSectionIds)
  const saved = new Map(savedRows.map(row => [row.questionId, row]))
  for (const question of questions) {
    if (!question.sectionId || !locked.has(question.sectionId)) continue
    const row = saved.get(question.id)
    answers[question.id] = row ? (row.textAnswer ?? row.selectedOptions) : []
  }
  return answers
}

export class DraftConflict extends Error {
  constructor(readonly snapshot: ReturnType<typeof draftSnapshot>) {
    super('Answers changed in another session. Review the updated draft before submitting.')
  }
}

// A pending autosave can reach the server just before a submit of the same answers.
export function matchesSnapshot(submitted: Answers, saved: Answers) {
  for (const id of new Set([...Object.keys(submitted), ...Object.keys(saved)])) {
    if (!answersMatch(normalizeAnswerIds(submitted[id]), normalizeAnswerIds(saved[id])))
      return false
  }
  return true
}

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

// Lock only the learner's result, not the shared test. PostgreSQL rechecks status
// after waiting for a concurrent writer. Read the deadline and revision in the same trip.
export async function lockDraft(
  tx: Prisma.TransactionClient,
  userId: string,
  testId: string,
  attemptId?: string
) {
  const id = attemptId ?? null
  const [row] = await tx.$queryRaw<
    Array<{
      id: string
      draftRevision: number
      startedAt: Date
      timeLimit: number
      mode: string
      difficulty: string
      adaptiveState: Prisma.JsonValue
      lockedSectionIds: string[]
    }>
  >`
    SELECT
      r.id,
      r."draftRevision",
      r."startedAt",
      t."timeLimit",
      t.mode::text AS mode,
      t.difficulty::text AS difficulty,
      r."adaptiveState",
      r."lockedSectionIds"
    FROM test_results r JOIN tests t ON t.id = r."testId"
    WHERE r."userId" = ${userId} AND r."testId" = ${testId} AND r.status = 'IN_PROGRESS'
      AND (${id}::text IS NULL OR r.id = ${id})
    ORDER BY r."attemptNumber" DESC LIMIT 1 FOR UPDATE OF r
  `
  return row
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
 * The data-modifying CTE runs once. Bump a draft only while the row is active.
 * A final answer write runs after grading and leaves the revision unchanged.
 * Call only with server-filtered question IDs after locking the active attempt.
 */
export async function writeAttemptAnswers(
  tx: Prisma.TransactionClient,
  attemptId: string,
  rows: AttemptAnswerWrite[]
) {
  if (!rows.length) return
  await tx.$executeRaw`
    WITH written AS (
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
    )
    UPDATE test_results SET "draftRevision" = "draftRevision" + 1
    WHERE id = ${attemptId} AND status = 'IN_PROGRESS'
  `
}
