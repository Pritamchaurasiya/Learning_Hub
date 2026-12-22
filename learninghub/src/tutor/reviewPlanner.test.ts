import { describe, expect, it } from 'vitest'
import type { ReviewCard } from './review'
import { reviewPlan } from './reviewPlanner'

const card = (due: number, id: string): ReviewCard => ({
  id,
  due,
  step: 0,
  quiz: { prompt: 'Question', choices: ['A', 'B', 'C', 'D'], correct: 0, hint: '', why: '' },
})

describe('review planner', () => {
  it('separates overdue, due now and future local calendar days', () => {
    const now = new Date(2026, 2, 8, 12).getTime()
    const midnight = (day: number) => new Date(2026, 2, day).getTime()
    const cards = [
      card(midnight(7), 'a'),
      card(midnight(8), 'b'),
      card(now, 'c'),
      card(now + 1, 'd'),
      card(midnight(9), 'e'),
      card(midnight(14), 'f'),
      card(midnight(15), 'g'),
    ]
    const plan = reviewPlan(cards, now)
    expect(plan.overdue).toBe(1)
    expect(plan.dueNow).toBe(3)
    expect(plan.next).toBe(now + 1)
    expect(plan.days.map(d => d.count)).toEqual([3, 1, 0, 0, 0, 0, 1])
    expect(plan.sessions).toBe(1)
    expect(cards).toHaveLength(7)
  })

  it('handles empty queues and workloads larger than one session', () => {
    const now = Date.now()
    expect(reviewPlan([], now)).toMatchObject({
      overdue: 0,
      dueNow: 0,
      next: undefined,
      sessions: 0,
    })
    const plan = reviewPlan(
      Array.from({ length: 21 }, (_, i) => card(now - i, String(i))),
      now
    )
    expect(plan.sessions).toBe(3)
  })
})
