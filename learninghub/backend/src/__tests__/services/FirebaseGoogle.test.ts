import { generateKeyPairSync } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { firebaseConfig, verifyGoogleClaims, verifyGoogleLogin } from '../../services/FirebaseGoogle'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
const project = 'learninghub-test'

function verify(extra: Record<string, unknown>) {
  const now = Math.floor(Date.now() / 1000)
  const token = jwt.sign(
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
    privateKey,
    { algorithm: 'RS256', keyid: 'test' }
  )
  return verifyGoogleClaims(token, pem, project)
}

describe('Firebase Google ID token verification', () => {
  it('extracts the verified student identity', () => {
    expect(verify({})).toEqual({
      email: 'student@example.org',
      uid: 'student-1',
      projectId: project,
    })
  })

  it.each([
    { aud: 'another-project' },
    { iss: 'invalid' },
    { email_verified: false },
    { sub: '' },
    { auth_time: 0 },
    { exp: 0 },
    { firebase: { sign_in_provider: 'password' } },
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
    const now = Math.floor(Date.now() / 1000)
    const forged = jwt.sign(
      {
        email: 'student@example.org',
        sub: 'student-1',
        email_verified: true,
        auth_time: now,
        exp: now + 3600,
        iss: `https://securetoken.google.com/${project}`,
        aud: project,
        firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['google-id'] } },
      },
      pem,
      { algorithm: 'HS256', keyid: 'test' }
    )
    expect(() => verifyGoogleClaims(forged, pem, project)).toThrow('Could not verify')
  })

  it('validates and trims public firebaseConfig values', () => {
    const saved = {
      id: process.env.FIREBASE_PROJECT_ID,
      key: process.env.FIREBASE_WEB_API_KEY,
      app: process.env.FIREBASE_WEB_APP_ID,
    }
    try {
      process.env.FIREBASE_PROJECT_ID = '  learninghub-spark  '
      process.env.FIREBASE_WEB_API_KEY = `  AIza${'A'.repeat(35)}  `
      process.env.FIREBASE_WEB_APP_ID = '  1:1234567890:web:abcdef123456  '
      expect(firebaseConfig()).toEqual({
        projectId: 'learninghub-spark',
        apiKey: `AIza${'A'.repeat(35)}`,
        appId: '1:1234567890:web:abcdef123456',
        authDomain: 'learninghub-spark.firebaseapp.com',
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
