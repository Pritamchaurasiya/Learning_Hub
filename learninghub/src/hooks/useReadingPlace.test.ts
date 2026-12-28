import { describe, expect, it } from 'vitest'
import { chooseReadingPlace } from './useReadingPlace'

describe('chooseReadingPlace', () => {
  it('uses the newer local position while offline changes are pending', () => {
    expect(
      chooseReadingPlace(
        { block: 12, fraction: 0.35, updatedAt: 2000 },
        { block: 4, fraction: 0.8, updatedAt: 1000 }
      )
    ).toEqual({ block: 12, fraction: 0.35 })
  })

  it('uses the server position when another device has saved more recently', () => {
    expect(
      chooseReadingPlace(
        { block: 2, fraction: 0.1, updatedAt: 1000 },
        { block: 19, fraction: 0.65, updatedAt: '2026-12-28T03:00:00.000Z' }
      )
    ).toEqual({ block: 19, fraction: 0.65 })
  })

  it('prefers the server when timestamps are equal or missing', () => {
    expect(
      chooseReadingPlace(
        { block: 1, fraction: 0.2, updatedAt: 1500 },
        { block: 3, fraction: 0.4, updatedAt: 1500 }
      )
    ).toEqual({ block: 3, fraction: 0.4 })
    expect(
      chooseReadingPlace(
        { block: 1, fraction: 0.2 },
        { block: 3, fraction: 0.4 }
      )
    ).toEqual({ block: 3, fraction: 0.4 })
  })

  it('returns the available position when only one source has data', () => {
    expect(chooseReadingPlace({ block: 7, fraction: 0.5 }, null)).toEqual({
      block: 7,
      fraction: 0.5,
    })
    expect(chooseReadingPlace(null, { block: 8, fraction: 0.25 })).toEqual({
      block: 8,
      fraction: 0.25,
    })
    expect(chooseReadingPlace(null, null)).toBeNull()
  })
})
