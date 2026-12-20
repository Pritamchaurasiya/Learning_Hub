import { Hono } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { bodyLimit } from 'hono/body-limit'
import { sql } from 'drizzle-orm'
import { ZodError } from 'zod'
import { answerBody, practiceBody, query, sessionBody } from '../lib/contracts'
import { db, Rejected } from './db'
import { session, identity, cookieName, jwk } from './auth'
import { plan, practice, answer } from './practice'
import { reservation, reserve } from './allowance'
import { search } from './search'
export const api = new Hono<{ Variables: { sub: string } }>().basePath('/api/studio')
api.onError((e, c) => {
  if (e instanceof Rejected) return c.json({ error: e.message }, e.status)
  if (e instanceof ZodError || e instanceof SyntaxError)
    return c.json({ error: 'Check the request and try again.' }, 400)
  console.error(
    'Tutor request failed',
    e.name,
    (e as { cause?: { code?: string } }).cause?.code,
  )
  return c.json({ error: 'Unable to save or retrieve your work. Please retry.' }, 503)
})
api.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  if (c.req.method === 'POST') {
    const allowed = process.env.TUTOR_LOCAL
      ? ['http://localhost:3210', 'http://127.0.0.1:3210']
      : ['https://learninghub-385.pages.dev']
    if (!allowed.includes(c.req.header('origin') ?? ''))
      throw new Rejected('Untrusted origin', 403)
    if (c.req.header('content-type')?.split(';')[0].trim() !== 'application/json')
      throw new Rejected('Use JSON')
  }
  await next()
})
api.use('*', bodyLimit({ maxSize: 4096 }))
api.get('/key', (c) => c.json(jwk, 200, { 'Cache-Control': 'public, max-age=300' }))
api.get('/health', async (c) => {
  const {
    rows: [row],
  } = await db.execute(sql`SELECT EXISTS(SELECT 1 FROM tutor_documents) AS ready`)
  return c.json({ ready: row.ready }, row.ready ? 200 : 503)
})
api.post('/session', async (c) => {
  const { ticket } = sessionBody.parse(await c.req.json())
  const result = await session(ticket, getCookie(c, cookieName))
  if (result.token)
    setCookie(c, cookieName, result.token, {
      httpOnly: true,
      secure: !process.env.TUTOR_LOCAL,
      sameSite: 'Strict',
      path: '/api/studio',
      maxAge: result.seconds,
    })
  return c.json({ profile: result.account ? 'account' : 'device' })
})
api.use('*', async (c, next) => {
  c.set('sub', await identity(getCookie(c, cookieName)))
  await next()
})
api.post('/allowance', async (c) => {
  const { units } = reservation.parse(await c.req.json())
  if (!(await reserve(c.get('sub'), units)))
    return c.json({ error: 'Daily AI allowance reached.' }, 429)
  return c.json({ allowed: true })
})
api.post('/session/end', (c) => {
  setCookie(c, cookieName, '', {
    httpOnly: true,
    secure: !process.env.TUTOR_LOCAL,
    sameSite: 'Strict',
    path: '/api/studio',
    maxAge: 0,
  })
  return c.json({ ended: true })
})
api.get('/plan', async (c) => c.json(await plan(c.get('sub'))))
api.get('/search', async (c) => c.json(await search(query.parse(c.req.query()).q)))
api.post('/practice', async (c) =>
  c.json(await practice(c.get('sub'), practiceBody.parse(await c.req.json()).lesson)),
)
api.post('/answer', async (c) => {
  const { attempt, choice } = answerBody.parse(await c.req.json())
  return c.json(await answer(c.get('sub'), attempt, choice))
})
