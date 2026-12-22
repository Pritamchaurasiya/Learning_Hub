import { afterEach, describe, expect, it, vi } from 'vitest'
import { addReview } from './review'
import {
  advanceReviewSession,
  clearCheckpoint,
  readCheckpoint,
  reconcileCheckpoint,
  startReviewSession,
  writeCheckpoint,
} from './reviewSession'
import { localTurn, topics } from './study'

const turn = localTurn(topics[0].title, 'Quiz', topics[0], '')
const base = addReview([], turn, 0, '123e4567-e89b-42d3-a456-426614174000')[0]

describe('daily review sessions', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('keeps checkpoints separate by account and expires old sessions', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    })
    const checkpoint = { session: startReviewSession([base], 1), savedAt: 1 }
    expect(writeCheckpoint('account-a', checkpoint)).toBe(true)
    expect(readCheckpoint('account-b', 2)).toBeUndefined()
    expect(readCheckpoint(undefined, 2)).toBeUndefined()
    expect(readCheckpoint('account-a', 2)).toEqual(checkpoint)
    expect(readCheckpoint('account-a', 86_400_002)).toBeUndefined()
    expect(store.size).toBe(0)
    writeCheckpoint(undefined, checkpoint)
    clearCheckpoint()
    expect(readCheckpoint()).toBeUndefined()
  })

  it('skips changed cards on resume and preserves an already saved answer', () => {
    const cards = [
      base,
      { ...base, id: '123e4567-e89b-42d3-a456-426614174001' },
      { ...base, id: '123e4567-e89b-42d3-a456-426614174002' },
    ]
    const session = startReviewSession(cards, 1)
    const saved = { session: { ...session, correct: 1 }, choice: 0, savedAt: 1 }
    expect(reconcileCheckpoint(saved, cards, 2).choice).toBe(0)
    const restored = reconcileCheckpoint({ session, savedAt: 1 }, [cards[2]], 2)
    expect(restored.session).toMatchObject({ index: 2, skipped: 2 })
    const missingAnswer = reconcileCheckpoint(saved, [cards[2]], 2)
    expect(missingAnswer.session).toMatchObject({ index: 2, correct: 1, skipped: 1 })
    expect(missingAnswer.choice).toBeUndefined()
  })
  it('selects at most ten due cards in stable order', () => {
    const cards = Array.from({ length: 15 }, (_, i) => ({
      ...base,
      id: String(i).padStart(2, '0'),
      due: 20 - i,
    }))
    const session = startReviewSession(cards, 19)
    expect(session.ids).toHaveLength(10)
    expect(session.ids[0]).toBe('14')
    expect(startReviewSession(cards, 0).ids).toEqual([])
  })

  it('skips removed or rescheduled cards and finishes cleanly', () => {
    const cards = ['a', 'b', 'c', 'd'].map(id => ({ ...base, id }))
    const session = startReviewSession(cards, 10)
    const next = advanceReviewSession(session, [cards[0], { ...cards[2], due: 100 }, cards[3]], 10)
    expect(next).toMatchObject({ index: 3, skipped: 2 })
    expect(advanceReviewSession(next, cards, 10)).toMatchObject({ index: 4, skipped: 2 })
  })
})
