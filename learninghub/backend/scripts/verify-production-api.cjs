// Integration test for the disposable PostgreSQL service in CI. Never run on a public host.
const { randomBytes, randomUUID } = require('node:crypto')
const assert = require('node:assert/strict')
const base = 'http://127.0.0.1:5000/api/v1'
const session = randomUUID()
const cookies = new Map()
let csrf

async function api(path, body, method = body ? 'POST' : 'GET') {
  const headers = { 'x-session-id': session, 'content-type': 'application/json' }
  if (csrf) headers['x-csrf-token'] = csrf
  if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => k + '=' + v).join('; ')
  const response = await fetch(base + path, {
    method,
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
  const [catalog, concurrent] = await Promise.all([api('/study/catalog'), api('/study/catalog')])
  assert.deepEqual(concurrent, catalog)
  assert.equal(catalog.find(item => item.slug === 'bca')?.lesson.id, 'lesson-bca')
  for (const row of catalog) {
    assert.deepEqual(Object.keys(row).sort(), ['lesson', 'name', 'slug'])
    assert.deepEqual(Object.keys(row.lesson).sort(), ['id', 'title'])
  }
  await assert.rejects(api('/study/lessons'), /401/)
  await assert.rejects(api('/updates'), /401/)
  const matches = await api('/tests?search=DSA%20systems&limit=1')
  assert.equal(matches[0].id, 'course-dsa-mastery-401')
  assert.equal((await api('/tests?search=DSA%20systems&limit=1&page=2')).length, 0)
  const username = 'ci_' + randomBytes(6).toString('hex')
  const email = username + '@example.invalid'
  const password = randomBytes(24).toString('base64url') + 'aA1!'
  const account = await api('/auth/register', { email, username, password })
  assert.equal(account.user.role, 'STUDENT')
  assert.ok(cookies.has('access_token') && cookies.has('refresh_token'))
  const previousAccess = cookies.get('access_token')
  const me = await api('/auth/me')
  assert.equal((me.user ?? me).id, account.user.id)
  const paths = await api('/study/paths')
  const path = paths.find(x => x.slug === 'bca')
  assert.ok(path)
  await api(
    '/auth/preferences',
    { examId: path.id, countryId: path.countryId, subjectIds: [] },
    'PUT'
  )
  const shelf = await api('/study/lessons?examId=' + path.id)
  assert.ok(shelf.length && shelf.every(row => row.examId === path.id))
  const notices = await api('/updates?examId=' + path.id)
  assert.ok(notices.length && notices.every(row => row.examId === path.id))
  const testSet = await api('/tests?examId=' + path.id)
  assert.ok(testSet.some(t => t.id === shelf[0].practiceId))
  const star = '/study/saved/' + notices[0].id
  await api(star, {}, 'PUT')
  await api(star, {}, 'PUT')
  assert.equal((await api('/updates?saved=true')).length, 1)
  await api(star, null, 'DELETE')
  assert.equal((await api('/updates?saved=true')).length, 0)
  const interest = '/study/interest/' + shelf[0].id
  await api(interest, {}, 'PUT')
  assert.equal((await api('/study/lessons?id=' + shelf[0].id))[0].interested, true)
  await api(interest, null, 'DELETE')
  console.log('Study paths, lessons, tests, notices, bookmarks and course interest passed.')
  const test = '/tests/course-dsa-mastery-401'
  const [first, otherTab] = await Promise.all([api(test + '/start', {}), api(test + '/start', {})])
  assert.equal(first.attempt_id, otherTab.attempt_id)
  assert.equal(first.questions.length, 2)
  assert.equal(
    first.questions.some(q => q.options.some(o => 'isCorrect' in o)),
    false
  )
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
  assert.equal(login.user.examPreference.examId, path.id)
  assert.ok(cookies.get('access_token') && cookies.get('access_token') !== previousAccess)
  const resumed = await api(test + '/start', {})
  assert.equal(resumed.attempt_id, first.attempt_id)
  assert.equal(resumed.answers[question.id], option)
  assert.equal(resumed.answered_count, 1)

  const attempt = { attempt_id: first.attempt_id }
  const cleared = { [question.id]: [] }
  await api(test + '/autosave', { ...attempt, answers: cleared })
  assert.deepEqual((await api(test + '/start', {})).answers, {})

  // Cross a concurrent autosave and two identical submissions. The committed grade
  // must remain authoritative regardless of network arrival order.
  const submission = {
    ...attempt,
    answers: { [question.id]: option },
    timeTaken: 99999,
    violations: [{ type: 'TAB_SWITCH', timestamp: Date.now() }],
  }
  const [a, b] = await Promise.all([
    api(test + '/submit', submission),
    api(test + '/submit', submission),
    api(test + '/autosave', { ...attempt, answers: cleared }).catch(error => {
      if (!error.message.includes('returned 404')) throw error
    }),
  ])
  assert.equal(a.status, 'COMPLETED')
  assert.equal(a.attempt_id, b.attempt_id)
  assert.equal(a.correct_count + a.incorrect_count, 1)
  assert.equal(a.unanswered_count, 1)
  assert.equal(a.score, b.score)
  assert.equal(a.correct_count, b.correct_count)
  const repeated = await api(test + '/submit', { ...submission, answers: {} })
  assert.equal(repeated.score, a.score)
  assert.equal(repeated.question_results.length, first.questions.length)
  assert.equal(repeated.correct_count + repeated.incorrect_count, 1)
  const details = await api('/tests/attempts/' + first.attempt_id)
  assert.equal(details.attempt_id, first.attempt_id)
  assert.equal(details.unanswered_count, 1)
  assert.equal(details.correct_count + details.incorrect_count, 1)
  const answer = details.question_results.find(q => q.question_id === question.id)
  assert.equal(answer.selected_options[0].id, option)
  assert.equal(answer.selected_options[0].text, question.options[0].text)
  assert.equal(details.telemetry_summary.total_violations, 1)
  assert.equal((await api(test + '/attempts')).results.length, 1)
  assert.equal((await api('/tests/attempts?limit=10')).results[0].answered_count, 1)
  await assert.rejects(api(test + '/autosave', { ...attempt, answers: cleared }), /returned 404/)

  const practice = '/tests/course-jee-mechanics-speed'
  assert.deepEqual((await api(practice + '/attempts')).results, [])
  const bundle = await api(practice + '/offline-bundle')
  const item = bundle.questions[0]
  const offline = {
    bundleId: bundle.bundleId,
    bundleSignature: bundle.signature,
    attemptId: 'offline_attempt_local',
    answers: { [item.id]: item.options[0].id },
    clientStartedAt: new Date(Date.now() - 30000).toISOString(),
    clientCompletedAt: new Date().toISOString(),
    totalElapsedSeconds: 30,
  }
  await assert.rejects(
    api(practice + '/offline-sync', {
      ...offline,
      bundleSignature: '0'.repeat(64),
    }),
    /returned 403/
  )
  const synced = await api(practice + '/offline-sync', offline)
  const replay = await api(practice + '/offline-sync', offline)
  assert.equal(replay.isDuplicate, true)
  assert.equal(synced.result.id, replay.result.id)
  assert.equal((await api(practice + '/attempts')).results.length, 1)
  const mfa = await api('/auth/mfa/setup', {})
  const code = () => require('speakeasy').totp({ secret: mfa.secret, encoding: 'base32' })
  await api('/auth/mfa/verify-enable', { token: code() })
  await api('/auth/logout', {})
  const challenge = await api('/auth/login', { email, password })
  assert.equal(challenge.mfaRequired, true)
  assert.equal(cookies.has('access_token') || cookies.has('refresh_token'), false)
  await api('/auth/mfa/verify-login', { mfaSessionToken: challenge.mfaSessionToken, token: code() })
  const previousRefresh = cookies.get('refresh_token')
  assert.ok(previousRefresh)
  await api('/auth/refresh', {})
  assert.ok(cookies.get('refresh_token') && previousRefresh !== cookies.get('refresh_token'))
  const refreshedUser = await api('/auth/me')
  assert.equal((refreshedUser.user ?? refreshedUser).id, account.user.id)
  console.log('MFA challenge, sign-in, cookie rotation and profile passed.')
  assert.equal((refreshedUser.user ?? refreshedUser).mfaEnabled, true)
  const { key } = await api('/auth/recovery-key', { currentPassword: password })
  assert.match(key, /^[a-f0-9]{32}$/)
  await api('/auth/logout', {})
  const reset = () =>
    api('/auth/reset-password', {
      token: key,
      newPassword: randomBytes(24).toString('hex') + 'aA1!',
    })
  const outcomes = await Promise.allSettled([reset(), reset()])
  assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1)
  assert.match(String(outcomes.find(r => r.status === 'rejected').reason), /returned 400/)
  console.log('Concurrent recovery used a single key exactly once.')
  console.log(
    'PostgreSQL, login, resume, clear, concurrent grading, history and offline replay passed.'
  )
}

verify().catch(error => {
  console.error(
    error.message,
    error.stack?.split('\n').find(line => line.includes('at verify ('))
  )
  process.exitCode = 1
})
