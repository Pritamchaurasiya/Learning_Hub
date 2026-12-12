// Integration test for the disposable PostgreSQL service in CI. Never run on a public host.
const { randomBytes, randomUUID } = require('node:crypto')
const assert = require('node:assert/strict')
const base = 'http://127.0.0.1:5000/api/v1'
const session = randomUUID()
const cookies = new Map()
let csrf

async function api(path, body) {
  const headers = { 'x-session-id': session, 'content-type': 'application/json' }
  if (csrf) headers['x-csrf-token'] = csrf
  if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => k + '=' + v).join('; ')
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  const result = await response.json()
  if (!response.ok)
    throw new Error(`${path} returned ${response.status} (${result.code || 'unknown'})`)
  for (const cookie of response.headers.getSetCookie()) {
    const [key, value] = cookie.split(';')[0].split('=')
    if (value) {
      assert.match(cookie, /HttpOnly/i)
      cookies.set(key, value)
    } else cookies.delete(key)
  }
  return result.data
}

async function verify() {
  assert.equal((await api('/health')).database.healthy, true)
  csrf = (await api('/csrf-token')).csrfToken
  assert.ok(csrf)
  const username = 'ci_' + randomBytes(6).toString('hex')
  const email = username + '@example.invalid'
  const password = randomBytes(24).toString('base64url') + 'aA1!'
  const account = await api('/auth/register', { email, username, password })
  assert.equal(account.user.role, 'STUDENT')
  assert.ok(cookies.has('access_token') && cookies.has('refresh_token'))
  const previousAccess = cookies.get('access_token')
  const me = await api('/auth/me')
  assert.equal((me.user ?? me).id, account.user.id)
  const test = '/tests/course-dsa-mastery-401'
  const first = await api(test + '/start', {})
  const question = first.questions[0]
  const option = question.options[0].id
  assert.ok(option)
  await api(test + '/autosave', {
    attempt_id: first.attempt_id,
    answers: { [question.id]: option },
  })
  await api('/auth/logout', {})
  assert.equal(cookies.has('access_token'), false)
  assert.equal(cookies.has('refresh_token'), false)
  const login = await api('/auth/login', { email, password })
  assert.equal(login.user.id, account.user.id)
  assert.ok(cookies.get('access_token') && cookies.get('access_token') !== previousAccess)
  const resumed = await api(test + '/start', {})
  assert.equal(resumed.attempt_id, first.attempt_id)
  assert.equal(resumed.answers[question.id], option)
  assert.equal(resumed.answered_count, 1)
  await api('/auth/logout', {})
  console.log('PostgreSQL, student registration, cookies, login, logout and saved answers passed.')
}

verify().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
