import { describe, expect, it } from 'vitest'
import type { ReviewCard } from './review'
import { reviewReadiness } from './reviewReadiness'

const card = (id: string, step: number, due: number): ReviewCard => ({
  id,
  step,
  due,
  quiz: { prompt: 'Question', choices: ['A', 'B', 'C', 'D'], correct: 0, hint: '', why: '' },
})

describe('review readiness', () => {
  it('counts stages and prioritizes due cards by stage, age and ID', () => {
    const cards = [
      card('b', 0, 20),
      card('a', 0, 20),
      card('older', 1, 1),
      card('long', 4, 101),
      card('building', 2, 102),
      card('future', 0, 101),
    ]
    const result = reviewReadiness(cards, 100)
    expect(result.stages).toEqual({ first: 3, building: 2, longer: 1 })
    expect(result.dueCount).toBe(3)
    expect(result.priority?.id).toBe('a')
    expect(cards[0].id).toBe('b')
  })

  it('handles empty queues and includes cards due at the boundary', () => {
    expect(reviewReadiness([], 100)).toEqual({
      stages: { first: 0, building: 0, longer: 0 },
      dueCount: 0,
      priority: undefined,
    })
    expect(reviewReadiness([card('a', 3, 100)], 100).priority?.id).toBe('a')
    expect(reviewReadiness([card('a', 3, 101)], 100).priority).toBeUndefined()
  })
})
