import { resolveSigningSecret } from '../../src/utils/signingSecret'

describe('resolveSigningSecret', () => {
  const originalEnv = process.env

  beforeEach(() => {
    process.env = { ...originalEnv }
    delete process.env.TEST_SIGNING_SECRET_A
    delete process.env.TEST_SIGNING_SECRET_B
    delete process.env.JWT_SECRET
  })

  afterAll(() => {
    process.env = originalEnv
  })

  it('prefers the dedicated env var when set', () => {
    process.env.TEST_SIGNING_SECRET_A = 'explicit-secret-value'
    process.env.JWT_SECRET = 'jwt-fallback-secret'

    const key = resolveSigningSecret({ envVar: 'TEST_SIGNING_SECRET_A', domain: 'domain-a' })
    expect(key).toBe('explicit-secret-value')
  })

  it('derives distinct domain-separated keys from JWT_SECRET', () => {
    process.env.JWT_SECRET = 'shared-jwt-secret'

    const keyA = resolveSigningSecret({ envVar: 'TEST_SIGNING_SECRET_A', domain: 'domain-a' })
    const keyB = resolveSigningSecret({ envVar: 'TEST_SIGNING_SECRET_B', domain: 'domain-b' })

    expect(keyA).not.toBe('shared-jwt-secret')
    expect(keyB).not.toBe('shared-jwt-secret')
    expect(keyA).not.toBe(keyB)
    expect(keyA).toMatch(/^[a-f0-9]{64}$/)
  })

  it('returns JWT_SECRET directly only when allowJwtSecretFallback is true', () => {
    process.env.JWT_SECRET = 'legacy-cert-jwt-secret'

    expect(
      resolveSigningSecret({
        envVar: 'TEST_SIGNING_SECRET_A',
        domain: 'certs',
        allowJwtSecretFallback: true,
      })
    ).toBe('legacy-cert-jwt-secret')
  })

  it('throws in production when neither dedicated secret nor JWT_SECRET is set', () => {
    process.env.NODE_ENV = 'production'

    expect(() =>
      resolveSigningSecret({ envVar: 'TEST_SIGNING_SECRET_A', domain: 'prod-domain' })
    ).toThrow(/TEST_SIGNING_SECRET_A/)
  })

  it('returns a stable random ephemeral key in non-production without env secrets', () => {
    process.env.NODE_ENV = 'test'

    const first = resolveSigningSecret({ envVar: 'TEST_SIGNING_SECRET_A', domain: 'dev-domain' })
    const second = resolveSigningSecret({ envVar: 'TEST_SIGNING_SECRET_A', domain: 'dev-domain' })

    expect(first).toBe(second)
    expect(first).toMatch(/^[a-f0-9]{64}$/)
  })
})
