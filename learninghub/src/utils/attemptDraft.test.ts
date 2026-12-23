import { describe, expect, it } from 'vitest'
import { mergeDraft, reconcileDraft, resolveAnswer, sameAnswer } from './attemptDraft'
import { useStore } from '../stores/useStore'

describe('recovering a test draft', () => {
  it('merges independent changes including an explicit local clear', () => {
    const draft = mergeDraft(
      { a: 'first', b: 'new' },
      { a: [], c: 'local' },
      { a: 'first', b: 'old' }
    )
    expect(draft.answers).toEqual({ b: 'new', c: 'local' })
    expect(draft.pendingAnswers).toEqual({ a: [], c: 'local' })
    expect(draft.conflicts).toEqual([])
  })

  it('treats an already saved edit as an acknowledgement after a lost response', () => {
    const draft = mergeDraft({ a: ['x', 'y'], b: 'z' }, { a: ['y', 'x'], b: ['z'], c: [] }, {})
    expect(draft.pendingAnswers).toEqual({})
    expect(draft.conflicts).toEqual([])
    expect(sameAnswer('one two', 'one  two')).toBe(false)
  })

  it('retains conflicts on reload, honors the server clear and queues only the chosen local edit', () => {
    const draft = mergeDraft({ a: 'upstream' }, { a: 'local', b: 'edit' }, { b: 'old' })
    expect(draft.conflicts).toEqual(['a', 'b'])
    const reload = mergeDraft(
      draft.savedAnswers,
      draft.pendingAnswers,
      draft.savedAnswers,
      draft.conflicts
    )
    expect(reload.conflicts).toEqual(draft.conflicts)
    const test = { ...useStore.getState().test, ...reload }
    const saved = resolveAnswer(test, 'b', false)
    expect(saved.answers).toEqual({ a: 'local' })
    expect(saved.conflicts).toEqual(['a'])
    const local = resolveAnswer(saved, 'a', true)
    expect(local.conflicts).toEqual([])
    expect(local.autosaveStatus).toBe('saving')
    expect(local.pendingAnswers).toEqual({ a: 'local' })
  })

  it('does not apply a response for a different attempt or an older revision', () => {
    const test = {
      ...useStore.getState().test,
      isActive: true,
      draftRevision: 3,
      attempt: {
        attemptId: 'active',
        testId: 'test',
        testTitle: 'Title',
        status: 'in_progress' as const,
        totalQuestions: 1,
        answeredQuestions: 0,
        startedAt: '2026-12-17T00:00:00Z',
      },
    }
    const changed = (id: string, revision: number) => ({
      code: 'DRAFT_CHANGED',
      details: { attempt_id: id, draft_revision: revision, answers: { q: 'a' } },
    })
    expect(reconcileDraft(test, changed('other', 4))).toBeNull()
    expect(reconcileDraft(test, changed('active', 2))).toBeNull()
    expect(reconcileDraft(test, changed('active', 4))?.attempt?.answeredQuestions).toBe(1)
  })
})
