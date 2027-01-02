import express from 'express'
import request from 'supertest'
import { authRateLimit } from '../../src/config/security'

describe('account reads and sign-in attempts', () => {
  it('keeps a bounded read counter independent of the five failed authentication attempts', async () => {
    const app = express()
    app.use('/api/v1/auth', authRateLimit)
    // Stand in for a request whose session ended while the page was open.
    app.use((_req, res) => res.sendStatus(401))
    const client = request(app)
    const base = '/api/v1/auth'
    for (const path of ['/me', '/preferences', '/sessions', '/me', '/preferences', '/sessions']) {
      const read = await client.get(base + path)
      expect(read.status).toBe(401)
      expect(read.headers['ratelimit-limit']).toBe('60')
    }
    for (const path of [
      '/register',
      '/REGISTER/',
      '/passkeys/register/options',
      '/passkeys/register',
      '/social/register',
    ]) {
      const signup = await client.post(base + path)
      expect(signup.status).toBe(401)
      expect(signup.headers['ratelimit-limit']).toBe('5')
    }
    expect((await client.post(base + '/register')).status).toBe(429)
    // Five failed signups still leave the normal (bounded) sign-in budget.
    for (let index = 0; index < 5; index++) {
      const attempt = await client.post(base + '/login')
      expect(attempt.status).toBe(401)
      expect(attempt.headers['ratelimit-limit']).toBe('5')
    }
    expect((await client.post(base + '/login')).status).toBe(429)
    expect((await client.post(base + '/register')).status).toBe(429)
    const prefUpdate = await client.put(base + '/preferences')
    expect(prefUpdate.status).toBe(401)
    expect(prefUpdate.headers['ratelimit-limit']).toBe('60')
    expect((await client.get(base + '/preferences')).status).toBe(401)
  })
})
