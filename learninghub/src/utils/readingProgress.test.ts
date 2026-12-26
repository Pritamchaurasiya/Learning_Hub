import { describe, expect, it } from '@jest/globals'
import { calculateReadingProgressPercent } from './readingProgress'

describe('calculateReadingProgressPercent', () => {
  it('counts the visible portion of the reader at the top of a long chapter', () => {
    expect(calculateReadingProgressPercent(200, 1000, 800)).toBe(60)
  })

  it('reaches 100 percent only when the full chapter has crossed the viewport', () => {
    expect(calculateReadingProgressPercent(-1200, 2000, 800)).toBe(100)
  })

  it('returns zero before the reader enters the viewport', () => {
    expect(calculateReadingProgressPercent(900, 1000, 800)).toBe(0)
  })

  it('treats a chapter that fully fits in the viewport as read', () => {
    expect(calculateReadingProgressPercent(0, 400, 800)).toBe(100)
  })

  it('handles invalid and zero-sized measurements safely', () => {
    expect(calculateReadingProgressPercent(0, 0, 800)).toBe(0)
    expect(calculateReadingProgressPercent(Number.NaN, 1000, 800)).toBe(0)
    expect(calculateReadingProgressPercent(0, 1000, 0)).toBe(0)
  })
})
