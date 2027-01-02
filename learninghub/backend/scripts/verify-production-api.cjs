// Integration test for the disposable PostgreSQL service in CI. Never run on a public host.
const { randomBytes, randomUUID } = require('node:crypto')
const assert = require('node:assert/strict')
const { computeAuditDigest } = require('../dist/src/utils/testsHelper')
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
  await assert.rejects(api('/study/review'), /401/)
  await assert.rejects(api('/study/today'), /401/)
  const matches = await api('/tests?search=DSA%20systems&limit=1')
  assert.equal(matches[0].id, 'course-dsa-mastery-401')
  assert.equal((await api('/tests?search=DSA%20systems&limit=1&page=2')).length, 0)
  const username = 'ci_' + randomBytes(6).toString('hex')
  const email = username + '@example.invalid'
  const password = randomBytes(24).toString('base64url') + 'aA1!'
  await assert.rejects(api('/courses/enrolled'), /401/)
  await assert.rejects(api('/courses/missing-course'), /404/)
  const account = await api('/auth/register', { email, username, password })
  assert.equal(account.user.role, 'STUDENT')
  assert.ok(cookies.has('access_token') && cookies.has('refresh_token'))
  const previousAccess = cookies.get('access_token')
  const me = await api('/auth/me')
  assert.equal((me.user ?? me).id, account.user.id)
  const book = '/ebooks/ebook-distributed-systems'
  const position = book + '/progress'
  const chapters = await api(book + '/chapters')
  assert.ok(chapters.some(row => row.id === 'ch-dist-2' && row.contentMarkdown.includes('Raft')))
  assert.equal(await api(position), null)
  await assert.rejects(api(position, { chapterId: 'ch-dsa-1', progressPercent: 20 }), /404/)
  await assert.rejects(api(position, { chapterId: 'ch-dist-2', progressPercent: 120 }), /400/)
  await api(position, { chapterId: 'ch-dist-2', progressPercent: 50 })
  assert.equal((await api(position)).lastChapterId, 'ch-dist-2')
  const queuePath = '/ai/tutor/review-queue'
  const initialQueue = await api(queuePath)
  assert.deepEqual(initialQueue, { owner: account.user.id, revision: 0, cards: [] })
  const reviewCard = {
    id: randomUUID(),
    quiz: {
      prompt: 'What is 2 + 2?',
      choices: ['2', '3', '4', '5'],
      correct: 2,
      hint: 'Add.',
      why: '2 + 2 = 4.',
    },
    due: Date.now(),
    step: 0,
  }
  const queueWrite = { ...initialQueue, cards: [reviewCard] }
  const writes = await Promise.allSettled([
    api(queuePath, queueWrite, 'PUT'),
    api(queuePath, queueWrite, 'PUT'),
  ])
  assert.equal(writes.filter(r => r.status === 'fulfilled').length, 1)
  assert.match(String(writes.find(r => r.status === 'rejected').reason), /409/)
  assert.equal((await api(queuePath)).revision, 1)
  await assert.rejects(api(queuePath, { ...queueWrite, owner: 'another-account' }, 'PUT'), /403/)
  await assert.rejects(
    api(queuePath, { ...queueWrite, cards: [reviewCard, reviewCard] }, 'PUT'),
    /400/
  )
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
  const practiceId = shelf[0].practiceId
  const course = '/courses/' + encodeURIComponent(practiceId)
  const lesson = course + '/lessons/' + encodeURIComponent(shelf[0].id)
  assert.deepEqual(await api('/courses/enrolled'), [])
  const practiceSet = await api(course)
  assert.equal(practiceSet.practice.lessonId, shelf[0].id)
  assert.equal(practiceSet.is_enrolled, false)
  assert.ok(!('questions' in practiceSet))
  const search = await api('/courses?q=' + encodeURIComponent(practiceSet.title))
  assert.deepEqual(
    search.map(row => row.id),
    [practiceId]
  )
  assert.deepEqual(await api('/courses?q=unmatched-' + randomUUID()), [])
  const savedEnrollments = await Promise.all([
    api(course + '/enroll', {}),
    api('/courses/enroll', { courseId: practiceId }),
  ])
  assert.equal(savedEnrollments[0].enrollment_id, savedEnrollments[1].enrollment_id)
  assert.deepEqual(
    (await api('/courses/enrolled')).map(row => row.id),
    [practiceId]
  )
  assert.equal((await api(course)).is_enrolled, true)
  const privateNote = randomUUID()
  await api(lesson + '/notes', { notes: privateNote }, 'PUT')
  await api(lesson + '/progress', { progress_percent: 75 }, 'PUT')
  assert.equal((await api(lesson + '/progress')).progress_percent, 75)
  assert.equal((await api(lesson + '/notes')).completed, false)
  const readingPlan = await api('/study/today')
  assert.equal(readingPlan.lesson.id, shelf[0].id)
  assert.equal(readingPlan.lesson.progress, 75)
  assert.equal(readingPlan.lesson.nextPracticeId, null)
  assert.equal((await api(lesson + '/complete', {})).completed, true)
  const ready = await api('/study/today')
  assert.equal(ready.lesson.progress, 100)
  assert.equal(ready.lesson.nextPracticeId, practiceId)
  const reading = await api(lesson + '/notes')
  assert.equal(reading.notes, privateNote)
  assert.equal(reading.completed, true)
  assert.equal((await api(course + '/progress')).progress_percent, 0)
  await assert.rejects(api(course + '/rate', { rating: 6 }), /400/)
  await api(course + '/rate', { rating: 4 })
  await api(course + '/rate', { rating: 5 })
  assert.equal((await api(course)).practice.myRating, 5)
  const ratings = await api(course + '/reviews')
  assert.equal(ratings[0].rating, 5)
  assert.equal(ratings[0].user.id, null)
  assert.ok(!JSON.stringify(ratings).includes(username))
  assert.deepEqual(await api('/contests'), [])
  await assert.rejects(api('/contests/missing/register', {}), /404/)
  console.log('Practice search, concurrent enrollment, notes, reading state and ratings passed.')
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
  const gradePath = '/tests/attempts/' + first.attempt_id + '/grades'
  const earlyHistory = await api('/tests/attempts?insights=true')
  assert.deepEqual(earlyHistory.topics, [])
  assert.equal(earlyHistory.results[0].status, 'IN_PROGRESS')
  await assert.rejects(api(gradePath), /404/)
  assert.equal(first.questions.length, 2)
  assert.equal(
    first.questions.some(q => q.options.some(o => 'isCorrect' in o)),
    false
  )
  const question = first.questions[0]
  const option = question.options[0].id
  assert.ok(option)
  assert.equal(first.draft_revision, 0)
  assert.ok(first.test_title)
  const initialSave = await api(test + '/autosave', {
    attempt_id: first.attempt_id,
    draft_revision: first.draft_revision,
    answers: { [question.id]: option },
  })
  assert.equal(initialSave.draft_revision, 1)
  const stale = {
    attempt_id: otherTab.attempt_id,
    draft_revision: otherTab.draft_revision,
    answers: { [question.id]: [] },
  }
  await assert.rejects(api(test + '/autosave', stale), /409 .*DRAFT_CHANGED/)
  await assert.rejects(api(test + '/submit', stale), /409 .*DRAFT_CHANGED/)
  await assert.rejects(api(test + '/autosave', { ...stale, draft_revision: -1 }), /400/)
  await api('/auth/logout', {})
  assert.equal(cookies.has('access_token'), false)
  assert.equal(cookies.has('refresh_token'), false)
  await assert.rejects(api(position), /401/)
  const login = await api('/auth/login', { email, password })
  assert.equal((await api(position)).percentComplete, 50)
  assert.equal(login.user.id, account.user.id)
  assert.equal(login.user.examPreference.examId, path.id)
  assert.ok(cookies.get('access_token') && cookies.get('access_token') !== previousAccess)
  const resumed = await api(test + '/start', { resume_attempt_id: first.attempt_id })
  assert.equal(resumed.draft_revision, initialSave.draft_revision)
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
  await assert.rejects(
    api(test + '/start', { resume_attempt_id: first.attempt_id }),
    /409 .*ATTEMPT_CLOSED/
  )
  const repeated = await api(test + '/submit', { ...submission, draft_revision: 0, answers: {} })
  assert.equal(repeated.score, a.score)
  assert.equal(repeated.question_results.length, first.questions.length)
  assert.equal(repeated.correct_count + repeated.incorrect_count, 1)
  const details = await api('/tests/attempts/' + first.attempt_id)
  assert.equal(details.attempt_id, first.attempt_id)
  const snapshot = await api(gradePath)
  assert.equal(snapshot.testResultId, first.attempt_id)
  assert.equal(snapshot.newTotalScore, details.score)
  assert.deepEqual(snapshot.grades, [])
  assert.equal(details.unanswered_count, 1)
  assert.equal(details.correct_count + details.incorrect_count, 1)
  const answer = details.question_results.find(q => q.question_id === question.id)
  assert.equal(answer.selected_options[0].id, option)
  assert.equal(answer.selected_options[0].text, question.options[0].text)
  assert.equal(details.telemetry_summary.total_violations, 1)
  assert.equal((await api(test + '/attempts')).results.length, 1)
  assert.equal((await api('/tests/attempts?limit=10')).results[0].answered_count, 1)
  const history = await api('/tests/attempts?insights=true')
  assert.equal(history.results[0].grading_status, null)
  assert.equal(history.results[0].passed, details.passed)
  assert.equal(history.results[0].answered_count, 1)
  assert.ok(!('attemptAnswers' in history.results[0]))
  assert.ok(history.topics.every(t => t.attempts === 1 && t.correct === Number(answer.is_correct)))
  const scorecardCode = computeAuditDigest(
    details.attempt_id,
    details.score,
    details.percentage,
    details.submitted_at
  )
  const certificate = await api(
    '/tests/verify-scorecard?attempt=' + first.attempt_id + '&code=' + scorecardCode
  )
  assert.equal(certificate.valid, true)
  assert.equal(certificate.total_questions, 2)
  assert.equal(certificate.incorrect_count, details.incorrect_count)
  assert.equal(certificate.correct_count, details.correct_count)
  assert.equal(certificate.unanswered_count, 1)
  assert.ok(!('attemptAnswers' in certificate))
  assert.ok(!('telemetry' in certificate))
  const pages = '/tests/attempts?insights=true&pageSize=1'
  const firstPage = await api(pages)
  assert.equal(firstPage.page.graded, 1)
  assert.equal(firstPage.page.best, details.percentage)
  assert.equal(firstPage.page.trend[0].id, first.attempt_id)
  assert.equal(firstPage.results[0].id, first.attempt_id)
  assert.deepEqual((await api(pages + '&after=' + first.attempt_id)).results, [])
  assert.deepEqual((await api(pages + '&view=WAITING')).results, [])
  await assert.rejects(api(pages + '&view=OTHER'), /400/)
  await assert.rejects(api(pages + '&after=missing'), /400/)
  await assert.rejects(api('/tests/attempts?insights=true&pageSize=51'), /400/)
  const studyStats = await api('/study/today')
  assert.equal(studyStats.testsGraded, 1)
  assert.equal(studyStats.testsPending, 0)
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
  const today = '/study/today?examId=' + path.id
  const review = '/study/review?examId=' + path.id
  const drill = '/tests/practice-pipeline'
  assert.deepEqual((await api('/tests/attempts?limit=10&examId=' + path.id)).results, [])
  const initial = await api(today)
  assert.equal(initial.testsAttempted, 0)
  assert.equal(initial.lesson.id, 'lesson-bca')
  assert.equal(initial.resume, null)
  await assert.rejects(api('/study/today?examId=a&examId=b'), /400/)
  const open = await api(drill + '/start', {})
  assert.equal(
    (await api('/tests/attempts?limit=10&examId=' + path.id)).results[0].id,
    open.attempt_id
  )
  const attemptInput = {
    attempt_id: open.attempt_id,
    answers: { 'pipeline-q1': 'pipeline-q1-o1', 'pipeline-q2': 'pipeline-q2-o3' },
  }
  // Concurrent writes from the same base must produce one winner even under contention.
  const changes = await Promise.allSettled([
    api(drill + '/autosave', { ...attemptInput, draft_revision: open.draft_revision }),
    api(drill + '/autosave', { ...attemptInput, draft_revision: open.draft_revision }),
  ])
  assert.equal(changes.filter(change => change.status === 'fulfilled').length, 1)
  assert.match(
    String(changes.find(change => change.status === 'rejected').reason),
    /409 .*DRAFT_CHANGED/
  )
  const active = await api(today)
  assert.equal(active.testsAttempted, 0)
  assert.equal(active.resume.answered, 2)
  assert.equal(active.resume.total, 3)
  assert.deepEqual(await api(review), [])
  const importMistakes = () =>
    api('/revision/generate', { source: 'mistakes', attempt_id: open.attempt_id })
  assert.deepEqual((await importMistakes()).cards, [])
  // Allow a submit racing its own identical save, without forcing the learner to retry.
  await api(drill + '/submit', {
    ...attemptInput,
    draft_revision: open.draft_revision,
    timeTaken: 5,
  })
  const imports = await Promise.all([importMistakes(), importMistakes()])
  assert.equal(imports[0].created_count + imports[1].created_count, 1)
  const deck = await api('/revision/deck')
  assert.equal(deck.cards.length, 1)
  const [card] = deck.cards
  assert.equal(card.front, open.questions.find(q => q.id === 'pipeline-q1').text)
  assert.equal(card.back, '16')
  const rate = () =>
    api('/revision/review', { card_id: card.id, quality: 4, revision: card.revision })
  const grades = await Promise.allSettled([rate(), rate()])
  assert.equal(grades.filter(g => g.status === 'fulfilled').length, 1)
  assert.match(String(grades.find(g => g.status === 'rejected').reason), /returned 409/)
  assert.equal((await api('/revision/stats')).due_today, 0)
  await assert.rejects(api('/revision/review', { card_id: card.id, quality: 8 }), /returned 400/)
  const plan = await api(today)
  assert.equal(plan.testsAttempted, 1)
  assert.equal(plan.testsPassed, 0)
  assert.equal(plan.dueCount, 1)
  assert.equal(plan.dueWithinDay, 0)
  assert.equal(plan.dueLaterThisWeek, 0)
  assert.equal(plan.lesson.nextPracticeId, null)
  assert.equal(plan.resume, null)
  assert.equal(plan.recentTests[0].title, 'BCA · Pipeline timing')
  assert.equal(Math.round(plan.recentTests[0].score), 33)
  assert.equal((await api('/study/today?examId=study-bsc-agriculture')).dueCount, 0)
  assert.deepEqual(await api('/study/review?examId=study-bsc-agriculture'), [])
  const batch = await api(review)
  assert.equal(batch.length, 1)
  const { id, questionId, revision, options } = batch[0]
  assert.equal(questionId, 'pipeline-q1')
  assert.ok(!('explanation' in batch[0]))
  assert.ok(options.every(o => !('isCorrect' in o)))
  const response = { id, questionId, revision, selected: ['pipeline-q1-o2'] }
  await assert.rejects(api('/study/review', { ...response, selected: ['pipeline-q2-o1'] }), /400/)
  await assert.rejects(
    api('/study/review', { ...response, selected: ['pipeline-q1-o2', 'pipeline-q1-o2'] }),
    /400/
  )
  await api('/auth/logout', {})
  const alt = 'alt_' + randomBytes(5).toString('hex')
  await api('/auth/register', { email: alt + '@example.invalid', username: alt, password })
  await assert.rejects(api(gradePath), /404/)
  const otherQueue = await api(queuePath)
  assert.equal(otherQueue.revision, 0)
  assert.deepEqual(otherQueue.cards, [])
  await assert.rejects(api(queuePath, queueWrite, 'PUT'), /403/)
  const otherReading = await api(lesson + '/notes')
  assert.equal(otherReading.notes, '')
  assert.equal(otherReading.completed, false)
  assert.equal((await api(lesson + '/progress')).progress_percent, 0)
  assert.equal((await api(today)).lesson.progress, 0)
  assert.equal((await api(today)).lesson.nextPracticeId, null)
  assert.equal((await api(course)).is_enrolled, false)
  assert.equal((await api(course)).practice.myRating, null)
  assert.deepEqual(await api('/courses/enrolled'), [])
  console.log('Enrollment, lesson notes and reading progress are isolated by account.')
  assert.deepEqual(await api(review), [])
  assert.deepEqual((await api('/revision/deck')).cards, [])
  assert.deepEqual((await importMistakes()).cards, [])
  await assert.rejects(rate(), /returned 404/)
  await assert.rejects(api('/study/review', response), /409/)
  await api('/auth/logout', {})
  await api('/auth/login', { email, password })
  const restoredCard = (await api('/revision/deck')).cards[0]
  assert.equal(restoredCard.id, card.id)
  assert.equal(restoredCard.repetitions, 1)
  assert.equal((await importMistakes()).created_count, 0)
  console.log('Saved flashcards, parallel import, revision checks and account isolation passed.')
  const replies = await Promise.allSettled([
    api('/study/review', response),
    api('/study/review', response),
  ])
  const saved = replies.filter(r => r.status === 'fulfilled')
  assert.equal(saved.length, 1)
  assert.match(String(replies.find(r => r.status === 'rejected').reason), /409/)
  assert.equal(saved[0].value.correct, true)
  assert.deepEqual(saved[0].value.answers, ['16'])
  const after = await api(today)
  assert.ok(Date.parse(after.nextDue) > Date.now() + 23 * 3600000)
  assert.equal(after.dueCount, 0)
  assert.equal(after.dueWithinDay, 1)
  assert.equal(after.dueLaterThisWeek, 0)
  assert.deepEqual(after.recentTests, plan.recentTests)
  assert.deepEqual(await api(review), [])
  console.log('Study plan, review isolation, progress, scheduling and concurrent answers passed.')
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
