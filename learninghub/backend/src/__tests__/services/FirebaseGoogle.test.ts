import { generateKeyPairSync } from 'node:crypto'
import jwt from 'jsonwebtoken'
import {
  firebaseConfig,
  parseEnabledProviders,
  verifyFirebaseClaims,
  verifyGoogleClaims,
  verifyGoogleLogin,
} from '../../services/FirebaseGoogle'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
const project = 'learninghub-test'

function sign(extra: Record<string, unknown>, alg: 'RS256' | 'HS256' = 'RS256') {
  const now = Math.floor(Date.now() / 1000)
  return jwt.sign(
    {
      email: 'Student@example.org',
      sub: 'student-1',
      email_verified: true,
      auth_time: now,
      exp: now + 3600,
      iss: `https://securetoken.google.com/${project}`,
      aud: project,
      firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['google-id'] } },
      ...extra,
    },
    alg === 'HS256' ? pem : privateKey,
    { algorithm: alg, keyid: 'test' }
  )
}

function verify(extra: Record<string, unknown>) {
  return verifyGoogleClaims(sign(extra), pem, project)
}

describe('Firebase multi-provider ID token verification', () => {
  it('extracts the verified Google student identity', () => {
    expect(verify({})).toEqual({
      email: 'student@example.org',
      uid: 'student-1',
      projectId: project,
      provider: 'google.com',
    })
  })

  it.each([
    ['github.com', 'gh-id'],
    ['microsoft.com', 'ms-id'],
  ] as const)('extracts verified %s identity when explicitly allowed', (provider, extId) => {
    const token = sign({
      firebase: { sign_in_provider: provider, identities: { [provider]: [extId] } },
    })
    expect(verifyFirebaseClaims(token, pem, project, ['google.com', provider])).toEqual({
      email: 'student@example.org',
      uid: 'student-1',
      projectId: project,
      provider,
    })
    // Rejects non-Google tokens on the Google-only verifier
    expect(() => verifyGoogleClaims(token, pem, project)).toThrow('Could not verify')
  })

  it('rejects disabled providers and missing provider identity entries', () => {
    const githubToken = sign({
      firebase: { sign_in_provider: 'github.com', identities: { 'github.com': ['gh-1'] } },
    })
    expect(() => verifyFirebaseClaims(githubToken, pem, project, ['google.com'])).toThrow(
      'Could not verify'
    )
    const emptyIdentities = sign({
      firebase: { sign_in_provider: 'github.com', identities: { 'github.com': [] } },
    })
    expect(() =>
      verifyFirebaseClaims(emptyIdentities, pem, project, ['google.com', 'github.com'])
    ).toThrow('Could not verify')
  })

  it.each([
    { aud: 'another-project' },
    { iss: 'invalid' },
    { email_verified: false },
    { sub: '' },
    { auth_time: 0 },
    { exp: 0 },
    { firebase: { sign_in_provider: 'password' } },
    { firebase: { sign_in_provider: 'anonymous', identities: {} } },
    { firebase: { sign_in_provider: 'google.com', identities: {} } },
    {
      firebase: {
        sign_in_provider: 'google.com',
        identities: { 'google.com': ['google-id'] },
        tenant: 'unexpected-tenant',
      },
    },
    { iat: Math.floor(Date.now() / 1000) + 3600 },
  ])('rejects invalid claims %j', extra => {
    expect(() => verify(extra)).toThrow('Could not verify')
  })

  it('rejects HS256 algorithm confusion tokens', () => {
    expect(() => verifyGoogleClaims(sign({}, 'HS256'), pem, project)).toThrow('Could not verify')
  })

  it('parses FIREBASE_AUTH_PROVIDERS safely, defaults when unset, and fails closed on invalid non-empty values', () => {
    expect(parseEnabledProviders(undefined)).toEqual(['google.com'])
    expect(parseEnabledProviders('   ')).toEqual(['google.com'])
    expect(parseEnabledProviders('password, anonymous, unknown')).toEqual([])
    expect(parseEnabledProviders('Google.com, GITHUB.COM, microsoft.com, github.com, apple.com')).toEqual([
      'google.com',
      'github.com',
      'microsoft.com',
    ])
  })

  it('rejects /firebase/google when google.com is omitted from FIREBASE_AUTH_PROVIDERS', async () => {
    const saved = {
      id: process.env.FIREBASE_PROJECT_ID,
      key: process.env.FIREBASE_WEB_API_KEY,
      app: process.env.FIREBASE_WEB_APP_ID,
      providers: process.env.FIREBASE_AUTH_PROVIDERS,
    }
    try {
      process.env.FIREBASE_PROJECT_ID = 'learninghub-spark'
      process.env.FIREBASE_WEB_API_KEY = `AIza${'A'.repeat(35)}`
      process.env.FIREBASE_WEB_APP_ID = '1:1234567890:web:abcdef123456'
      process.env.FIREBASE_AUTH_PROVIDERS = 'github.com'
      await expect(verifyGoogleLogin('invalid')).rejects.toMatchObject({ statusCode: 503 })
    } finally {
      if (saved.id === undefined) delete process.env.FIREBASE_PROJECT_ID
      else process.env.FIREBASE_PROJECT_ID = saved.id
      if (saved.key === undefined) delete process.env.FIREBASE_WEB_API_KEY
      else process.env.FIREBASE_WEB_API_KEY = saved.key
      if (saved.app === undefined) delete process.env.FIREBASE_WEB_APP_ID
      else process.env.FIREBASE_WEB_APP_ID = saved.app
      if (saved.providers === undefined) delete process.env.FIREBASE_AUTH_PROVIDERS
      else process.env.FIREBASE_AUTH_PROVIDERS = saved.providers
    }
  })

  it('validates and trims public firebaseConfig values', () => {
    const saved = {
      id: process.env.FIREBASE_PROJECT_ID,
      key: process.env.FIREBASE_WEB_API_KEY,
      app: process.env.FIREBASE_WEB_APP_ID,
      providers: process.env.FIREBASE_AUTH_PROVIDERS,
    }
    try {
      process.env.FIREBASE_PROJECT_ID = '  learninghub-spark  '
      process.env.FIREBASE_WEB_API_KEY = `  AIza${'A'.repeat(35)}  `
      process.env.FIREBASE_WEB_APP_ID = '  1:1234567890:web:abcdef123456  '
      process.env.FIREBASE_AUTH_PROVIDERS = 'google.com, github.com'
      expect(firebaseConfig()).toEqual({
        projectId: 'learninghub-spark',
        apiKey: `AIza${'A'.repeat(35)}`,
        appId: '1:1234567890:web:abcdef123456',
        authDomain: 'learninghub-spark.firebaseapp.com',
        providers: ['google.com', 'github.com'],
      })
      process.env.FIREBASE_PROJECT_ID = 'INVALID_UPPERCASE'
      expect(firebaseConfig()).toBeNull()
    } finally {
      if (saved.id === undefined) delete process.env.FIREBASE_PROJECT_ID
      else process.env.FIREBASE_PROJECT_ID = saved.id
      if (saved.key === undefined) delete process.env.FIREBASE_WEB_API_KEY
      else process.env.FIREBASE_WEB_API_KEY = saved.key
      if (saved.app === undefined) delete process.env.FIREBASE_WEB_APP_ID
      else process.env.FIREBASE_WEB_APP_ID = saved.app
      if (saved.providers === undefined) delete process.env.FIREBASE_AUTH_PROVIDERS
      else process.env.FIREBASE_AUTH_PROVIDERS = saved.providers
    }
  })

  it('rejects an invalid signature', () => {
    expect(() => verifyGoogleClaims('not.a.token', pem, project)).toThrow('Could not verify')
  })

  it('rejects an unconfigured provider before contacting Google', async () => {
    const old = process.env.FIREBASE_PROJECT_ID
    delete process.env.FIREBASE_PROJECT_ID
    try {
      await expect(verifyGoogleLogin('invalid')).rejects.toMatchObject({ statusCode: 503 })
    } finally {
      if (old) process.env.FIREBASE_PROJECT_ID = old
    }
  })
})
