import test from 'node:test'
import assert from 'node:assert/strict'
import { isolated } from '../scripts/local'
import { createHmac, randomUUID } from 'node:crypto'
import { SignJWT } from 'jose'
import type { Challenge, Grade, Plan } from '../lib/contracts'
test('session, signed quiz, concurrency, replay and search in PostgreSQL', async (t) => {
  const cleanup = await isolated(56439)
  t.after(cleanup)
  const { api } = await import('../server/api')
  let cookie = ''
  const call = (path: string, body?: unknown, origin = 'http://127.0.0.1:3210') =>
    api.request('/api/studio/' + path, {
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      headers: { cookie, origin, 'content-type': 'application/json' },
    })
  assert.equal((await call('plan')).status, 401)
  assert.equal((await call('session', {}, 'https://not-learninghub.example')).status, 403)
  const session = await call('session', {})
  assert.equal(session.status, 200)
  const first = session.headers.get('set-cookie')!
  assert.match(first, /HttpOnly/i)
  cookie = first.split(';')[0]
  assert.equal((await call('search?q=velocity')).status, 200)
  assert.equal(((await (await call('search?q=velocity')).json()) as unknown[]).length, 1)
  assert.equal(
    ((await (await call('search?q=journey')).json()) as { id: string }[])[0]?.id,
    'lesson-neet-ug',
  )
  const p = (await (await call('plan')).json()) as Plan
  assert.equal(p.answered, 0)
  const lesson = p.suggested
  assert.equal(lesson, 'lesson-neet-ug')
  assert.equal((await call('practice', { lesson, correct: true })).status, 400)
  const a = (await (await call('practice', { lesson })).json()) as Challenge
  assert.ok(!('answer' in a))
  const b = (await (await call('practice', { lesson })).json()) as Challenge
  const input = { attempt: a.attempt, choice: a.choices.indexOf('14 m') }
  assert.equal((await call('answer', { ...input, elapsed: 2 })).status, 400)
  assert.equal((await call('answer', { ...input, attempt: a.attempt + 'xx' })).status, 409)
  await new Promise((r) => setTimeout(r, 380))
  const rs = await Promise.all([call('answer', input), call('answer', input)])
  const grades = await Promise.all(rs.map((r) => r.json() as Promise<Grade>))
  assert.equal(grades[0].correct, true)
  assert.deepEqual(grades[0], grades[1])
  assert.equal((await call('answer', { ...input, choice: (input.choice + 1) % 3 })).status, 409)
  assert.equal((await call('answer', { attempt: b.attempt, choice: 1 })).status, 409)
  const value = (await (await call('plan')).json()) as Plan
  assert.deepEqual([value.streak, value.answered, value.correct], [1, 1, 1])
  assert.equal((await call('practice', { lesson })).status, 409)
  assert.equal((await call('allowance', { units: 81 })).status, 400)
  const debits = await Promise.all(
    Array.from({ length: 10 }, () => call('allowance', { units: 80 })),
  )
  assert.equal(debits.filter((r) => r.status === 200).length, 9)
  assert.equal(debits.filter((r) => r.status === 429).length, 1)
  assert.equal((await call('allowance', { units: 250, depth: 'deep' })).status, 429)
  assert.equal((await call('allowance', { units: 361, depth: 'deep' })).status, 400)
  const { pool } = await import('../server/db')
  const ledger = () => pool.query('SELECT scope, units FROM tutor_ai_usage ORDER BY scope')
  const { rows } = await ledger()
  assert.deepEqual(
    rows.map((row) => row.units),
    [720, 720],
  )
  assert.match(rows[0].scope, /^[a-f0-9]{64}$/)
  await pool.query("UPDATE tutor_ai_usage SET units=7600 WHERE scope='shared'")
  const signingKey = createHmac('sha256', process.env.JWT_SECRET!)
    .update('lh-studio-v1:launch')
    .digest()
  const ticket = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience('studio-launch')
    .setIssuer('learninghub')
    .setSubject('account:' + randomUUID())
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime('45s')
    .sign(signingKey)
  const login = await call('session', { ticket })
  assert.equal(login.status, 200)
  cookie = login.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await call('session', { ticket })).status, 409)
  assert.equal((await call('allowance', { units: 30 })).status, 429)
  assert.equal((await ledger()).rows.length, 2)
  assert.equal((await call('answer', input)).status, 409)
  assert.equal(((await (await call('plan')).json()) as Plan).answered, 0)
})
