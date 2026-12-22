import { afterEach, describe, expect, it, vi } from 'vitest'
import { addReview, gradeReview, importReviews, loadReviews, saveReviews } from './review'
import { localTurn, topics } from './study'

const turn = localTurn(topics[0].title, 'Quiz', topics[0], '')
const id = '123e4567-e89b-42d3-a456-426614174000'
const day = 86_400_000

afterEach(() => vi.unstubAllGlobals())

describe('device review queue', () => {
  it('imports without replacing account progress or duplicating quizzes', () => {
    const base = addReview([], turn, 1000, id)
    const newer = gradeReview(base[0], true, 2000)
    expect(importReviews([newer], base)).toEqual([newer])
    expect(importReviews([], base)).toEqual(base)
    const duplicate = { ...base[0], id: '123e4567-e89b-42d3-a456-426614174001' }
    expect(importReviews([newer], [duplicate])).toEqual([newer])
  })
  it('adds once and schedules correct and incorrect answers', () => {
    const list = addReview([], turn, 1000, id)
    expect(addReview(list, turn, 2000, id)).toBe(list)
    const first = gradeReview(list[0], true, 2000)
    expect(first).toMatchObject({ step: 1, due: 2000 + day })
    const second = gradeReview(first, true, 3000)
    expect(second).toMatchObject({ step: 2, due: 3000 + 3 * day })
    expect(gradeReview(second, false, 4000)).toMatchObject({ step: 1, due: 604000 })
    expect(gradeReview({ ...first, step: 4 }, true, 0)).toMatchObject({ step: 4, due: 30 * day })
    expect(gradeReview(list[0], false, 0).step).toBe(0)
  })

  it('validates stored cards and preserves unreadable storage', () => {
    let stored: string | null = null
    vi.stubGlobal('localStorage', {
      getItem: () => stored,
      setItem: (_key: string, value: string) => {
        stored = value
      },
    })
    expect(loadReviews()).toEqual([])
    const list = addReview([], turn, 1000, id)
    saveReviews(list)
    expect(loadReviews()).toEqual(list)
    stored = '{"broken":true}'
    expect(() => loadReviews()).toThrow()
    expect(stored).toBe('{"broken":true}')
  })

  it('rejects invalid quiz data and a full queue', () => {
    expect(() => addReview([], { ...turn, quiz: undefined }, 0, id)).toThrow()
    const base = addReview([], turn, 0, id)[0]
    const full = Array.from({ length: 100 }, (_, i) => ({
      ...base,
      quiz: { ...base.quiz, prompt: String(i) },
    }))
    expect(() => addReview(full, turn, 0, id)).toThrow('Review limit')
  })
})
