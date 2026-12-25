import { generateKeyPairSync } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { verifyGoogleClaims, verifyGoogleLogin } from '../../services/FirebaseGoogle'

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
    { iat: Math.floor(Date.now() / 1000) + 3600 },
  ])('rejects invalid claims %j', extra => {
    expect(() => verify(extra)).toThrow('Could not verify')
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
