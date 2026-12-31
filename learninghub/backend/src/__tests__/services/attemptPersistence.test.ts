import { draftSnapshot, matchesSnapshot, DraftConflict } from '../../services/attemptPersistence'

describe('attempt draft persistence contract', () => {
  it('builds a minimal snapshot and omits cleared answers', () => {
    const snapshot = draftSnapshot('attempt-1', 7, [
      { questionId: 'q-text', selectedOptions: [], textAnswer: 'Explain recursion' },
      { questionId: 'q-single', selectedOptions: ['option-a'], textAnswer: null },
      { questionId: 'q-multi', selectedOptions: ['option-b', 'option-c'], textAnswer: null },
      { questionId: 'q-cleared', selectedOptions: [], textAnswer: '' },
    ])

    expect(snapshot).toEqual({
      attempt_id: 'attempt-1',
      draft_revision: 7,
      answers: {
        'q-text': 'Explain recursion',
        'q-single': 'option-a',
        'q-multi': ['option-b', 'option-c'],
      },
    })
  })

  it('matches multi-select answers independent of option order', () => {
    expect(
      matchesSnapshot(
        { q1: ['option-a', 'option-b'] },
        { q1: ['option-b', 'option-a'] }
      )
    ).toBe(true)
  })

  it('detects a changed answer from another session', () => {
    expect(matchesSnapshot({ q1: 'mine' }, { q1: 'theirs' })).toBe(false)
  })

  it('detects answers saved by another session but missing from the submission', () => {
    expect(matchesSnapshot({}, { q1: 'saved-elsewhere' })).toBe(false)
  })

  it('treats an explicit clear as equivalent to an absent saved answer', () => {
    expect(matchesSnapshot({ q1: [] }, {})).toBe(true)
    expect(matchesSnapshot({ q1: '' }, {})).toBe(true)
  })

  it('carries the server snapshot on a draft conflict', () => {
    const snapshot = draftSnapshot('attempt-1', 8, [
      { questionId: 'q1', selectedOptions: ['option-a'], textAnswer: null },
    ])
    const conflict = new DraftConflict(snapshot)

    expect(conflict.message).toMatch(/answers changed in another session/i)
    expect(conflict.snapshot).toEqual(snapshot)
  })
})
