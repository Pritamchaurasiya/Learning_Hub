import type { UnifiedTestState } from '../stores/types'

type Answer = string | string[]
type Answers = Record<string, Answer>
type Snapshot = { attempt_id: string; draft_revision: number; answers: Answers }

function options(value?: Answer) {
  if (!value) return []
  return Array.isArray(value) ? [...value].sort() : value.trim() ? [value] : []
}

export function sameAnswer(a?: Answer, b?: Answer) {
  const left = options(a)
  const right = options(b)
  return left.length === right.length && left.every((item, i) => item === right[i])
}

export function applyPatch(saved: Answers, patch: Answers) {
  const next = { ...saved }
  for (const [id, value] of Object.entries(patch)) {
    if (sameAnswer(value, undefined)) delete next[id]
    else next[id] = value
  }
  return next
}

// Three-way merge, touching only queued edits. Absence in the patch means unchanged.
// An empty array in the patch is an intentional clear, even across a reload.
export function mergeDraft(
  saved: Answers,
  queued: Answers,
  base?: Answers,
  unresolved: string[] = []
) {
  const pendingAnswers: Answers = {}
  const conflicts: string[] = []
  const prior = new Set(unresolved)
  for (const [id, local] of Object.entries(queued)) {
    if (sameAnswer(local, saved[id])) continue
    pendingAnswers[id] = local
    if (prior.has(id) || (base && !sameAnswer(saved[id], base[id]))) conflicts.push(id)
  }
  const answers = applyPatch(saved, pendingAnswers)
  return { answers, pendingAnswers, savedAnswers: saved, conflicts }
}

function withDraft(test: UnifiedTestState, draft: ReturnType<typeof mergeDraft>): UnifiedTestState {
  const answeredQuestions = Object.keys(draft.answers).length
  const attempt = test.attempt ? { ...test.attempt, answeredQuestions } : null
  return {
    ...test,
    ...draft,
    attempt,
    currentAttempt: attempt,
    autosaveStatus: draft.conflicts.length
      ? 'error'
      : Object.keys(draft.pendingAnswers).length
        ? 'saving'
        : 'saved',
  }
}

export function reconcileDraft(test: UnifiedTestState, error: unknown) {
  const { code, details } = (error ?? {}) as { code?: string; details?: Snapshot }
  return code === 'DRAFT_CHANGED' ? acceptSnapshot(test, details) : null
}

export function acceptSnapshot(test: UnifiedTestState, details?: Snapshot) {
  if (
    !details ||
    !test.isActive ||
    details.attempt_id !== test.attempt?.attemptId ||
    !Number.isInteger(details.draft_revision) ||
    details.draft_revision < (test.draftRevision ?? 0) ||
    !details.answers ||
    typeof details.answers !== 'object' ||
    Array.isArray(details.answers)
  )
    return null
  const draft = mergeDraft(
    details.answers,
    test.pendingAnswers ?? {},
    test.savedAnswers,
    test.conflicts
  )
  return { ...withDraft(test, draft), draftRevision: details.draft_revision }
}

export function resolveAnswer(test: UnifiedTestState, id: string, useLocal: boolean) {
  if (!test.conflicts?.includes(id)) return test
  const queued = { ...test.pendingAnswers }
  if (!useLocal) delete queued[id]
  const saved = test.savedAnswers ?? {}
  return withDraft(
    test,
    mergeDraft(
      saved,
      queued,
      saved,
      test.conflicts.filter(key => key !== id)
    )
  )
}
