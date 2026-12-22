import { describe, expect, it } from 'vitest'
import { addReview } from './review'
import { advanceReviewSession, startReviewSession } from './reviewSession'
import { localTurn, topics } from './study'

const turn = localTurn(topics[0].title, 'Quiz', topics[0], '')
const base = addReview([], turn, 0, '123e4567-e89b-42d3-a456-426614174000')[0]

describe('daily review sessions', () => {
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
