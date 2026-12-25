// Run against an isolated, migrated PostgreSQL database after tsc.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const url = new URL(process.env.DATABASE_URL)
assert.equal(process.env.NODE_ENV, 'test')
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && !url.search)
assert.match(url.pathname, /^\/(test_db|[a-z0-9_]+_test)$/)
assert.ok(!process.env.DATABASE_URL_REPLICA)
assert.notEqual(process.env.REDIS_ENABLED, 'true')
const { prisma } = require('../dist/src/prismaClient')
const api = require('../dist/src/controllers/testsController')
const { testEngineService } = require('../dist/src/services/TestEngineService')
const userId = randomUUID()
const testIds = []
function call(fn, id, body = {}) {
  return new Promise((resolve, reject) =>
    fn(
      { user: { userId }, params: { id }, body, query: {} },
      {
        status(code) {
          this.code = code
          return this
        },
        json(payload) {
          if (this.code >= 400) reject(Object.assign(Error(payload.message), { code: this.code }))
          else resolve(payload.data)
        },
      },
      reject
    )
  )
}
const create = async (types, legacy = false) => {
  const testId = randomUUID()
  testIds.push(testId)
  await prisma.test.create({
    data: {
      id: testId,
      title: 'Adaptive fixture',
      mode: legacy ? 'PRACTICE' : 'ADAPTIVE',
      difficulty: legacy ? 'ADAPTIVE' : 'MIXED',
      timeLimit: 1,
      maxAttempts: 5,
      passingScore: 40,
      questions: {
        create: types.map((type, order) => ({
          order,
          type,
          tags: ['Algebra', 'Algebra'],
          difficulty: 0.5,
          text: 'Question ' + order,
          options: {
            create: Array.from({ length: type === 'NUMERICAL' ? 1 : 4 }, (_, i) => ({
              order: i,
              text: type === 'NUMERICAL' ? '100' : 'Choice ' + i,
              isCorrect: i === 0 || (i === 1 && type === 'MSQ'),
            })),
          },
        })),
      },
    },
  })
  return testId
}
const answer = (id, start, q, rev) =>
  call(api.processAdaptiveStep, id, {
    attempt_id: start.attempt_id,
    question_id: q.id,
    draft_revision: rev,
    confidence: 'HIGH',
    selected_option_id:
      q.type === 'NUMERICAL'
        ? '1.005e2'
        : q.options.slice(0, q.type === 'MSQ' ? 2 : 1).map(o => o.id),
  })
const load = id => prisma.testResult.findUniqueOrThrow({ where: { id } })
const xp = async () => (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).xp
async function verify() {
  await prisma.user.create({
    data: { id: userId, email: userId + '@example.invalid', password: 'test-only' },
  })
  const testId = await create(['NUMERICAL', 'MCQ', 'MSQ'], true)
  const [start, duplicate] = await Promise.all([
    call(api.startTest, testId),
    call(api.startTest, testId),
  ])
  assert.equal(duplicate.attempt_id, start.attempt_id)
  assert.equal(start.mode, 'ADAPTIVE')
  assert.equal(start.questions.length, 1)
  assert.equal(start.adaptive.minimum, 3)
  const attemptId = start.attempt_id
  const questions = await prisma.question.findMany({ where: { testId } })
  const skipped = questions.find(q => q.id !== start.questions[0].id)
  await assert.rejects(
    call(api.processAdaptiveStep, testId, {
      attempt_id: attemptId,
      question_id: skipped.id,
      selected_option_id: 'x',
    }),
    { code: 409 }
  )
  let q = start.questions[0]
  for (let i = 0; i < 3; i++) {
    assert.ok(!q.options.some(o => 'isCorrect' in o))
    if (q.type === 'NUMERICAL') assert.equal(q.options.length, 0)
    assert.equal(
      (await testEngineService.getNextAdaptiveTestQuestion(testId, userId, [q.id])).id,
      q.id
    )
    const [result, replay] = await Promise.all([
      answer(testId, start, q, i),
      answer(testId, start, q, i),
    ])
    assert.equal(result.isCorrect, true)
    assert.equal(result.draft.draft_revision, i + 1)
    assert.equal(replay.draft.draft_revision, i + 1)
    assert.equal(replay.nextQuestion?.id, result.nextQuestion?.id)
    if (i < 2) {
      const late = await call(api.autosaveTest, testId, {
        attempt_id: attemptId,
        answers: { [q.id]: 'late' },
        draft_revision: i + 1,
      })
      assert.equal(late.saved_count, 0)
      assert.equal(
        (await call(api.startTest, testId, { resume_attempt_id: attemptId })).questions[0].id,
        result.nextQuestion.id
      )
    }
    q = result.nextQuestion
  }
  const completed = await load(attemptId)
  assert.equal(completed.status, 'COMPLETED')
  assert.equal(completed.totalPoints, 100)
  assert.equal(completed.adaptiveState.confirmed.length, 3)
  assert.equal(
    await prisma.testAttemptAnswer.count({
      where: { testResultId: attemptId, confidence: 'HIGH' },
    }),
    3
  )
  assert.equal(await xp(), 25)
  assert.equal(
    (await prisma.topicPerformance.findFirstOrThrow({ where: { userId } })).totalAttempts,
    3
  )
  const submit = attempt_id => call(api.submitTest, testId, { attempt_id, answers: {} })
  assert.equal((await submit(attemptId)).score, completed.score)
  const early = await call(api.startTest, testId)
  await answer(testId, early, early.questions[0], 0)
  const feedback = await submit(early.attempt_id)
  assert.equal(feedback.incomplete, true)
  assert.equal(feedback.score, null)
  assert.equal(feedback.passed, null)
  assert.equal(feedback.question_results.length, 1)
  assert.equal((await submit(early.attempt_id)).incomplete, true)
  const empty = await call(api.startTest, testId)
  const expire = async id => {
    await prisma.testResult.update({
      where: { id },
      data: { startedAt: new Date(Date.now() - 70000) },
    })
    await Promise.all([
      testEngineService.processExpiredTestSubmission(id),
      testEngineService.processExpiredTestSubmission(id),
    ])
    return load(id)
  }
  assert.equal((await expire(empty.attempt_id)).status, 'ABANDONED')
  assert.equal(await xp(), 25)
  const largeId = await create(Array(25).fill('MCQ'))
  const timed = await call(api.startTest, largeId)
  q = timed.questions[0]
  for (let i = 0; i < 5; i++) q = (await answer(largeId, timed, q, i)).nextQuestion
  const timeout = await expire(timed.attempt_id)
  assert.equal(timeout.status, 'TIMEOUT')
  assert.equal(timeout.totalPoints, 100)
  assert.equal(await xp(), 50)
  const full = await call(api.startTest, largeId)
  q = full.questions[0]
  const seen = new Set()
  while (q) {
    assert.ok(!seen.has(q.id) && seen.size < 15)
    seen.add(q.id)
    q = (await answer(largeId, full, q, seen.size - 1)).nextQuestion
  }
  assert.equal(seen.size, 15)
  console.log(
    'Adaptive attempts, numerical and multiple choice, concurrency, resume, XP, timeout, early finish and cap passed.'
  )
}
verify()
  .finally(async () => {
    await prisma.$executeRaw`DELETE FROM tests WHERE id=ANY(${testIds}::text[])`
    await prisma.$executeRaw`DELETE FROM users WHERE id=${userId}`
    await prisma.$disconnect()
  })
  .then(
    () => process.exit(0),
    err => {
      console.error(err)
      process.exit(1)
    }
  )
