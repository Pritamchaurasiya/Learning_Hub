import { describe, expect, it } from 'vitest'
import { authDestination } from './authDestination'

describe('post-login navigation', () => {
  it('preserves the requested assessment and result identifier', () => {
    const from = { pathname: '/tests-a', search: '?attempt=attempt-42' }
    expect(authDestination({ from })).toEqual(from)
  })

  it.each(['//external.example', 'https://external.example', '/\\external.example', '/auth', '/'])(
    'falls back for %s',
    pathname => {
      expect(authDestination({ from: { pathname } })).toBe('/dashboard')
    }
  )

  it('opens the dashboard for a direct login', () => {
    expect(authDestination(null)).toBe('/dashboard')
  })
})
