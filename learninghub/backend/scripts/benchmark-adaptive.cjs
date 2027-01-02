// Compare the same controller and step service on both revisions after tsc.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const url = new URL(process.env.DATABASE_URL)
assert.equal(process.env.NODE_ENV, 'test')
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && !url.search)
assert.match(url.pathname, /^\/(test_db|[a-z0-9_]+_test)$/)
assert.ok(!process.env.DATABASE_URL_REPLICA)
assert.notEqual(process.env.REDIS_ENABLED, 'true')
const { prisma } = require('../dist/src/prismaClient')
const { startTest } = require('../dist/src/controllers/testsController')
const {
  adaptiveAssessmentEngine: engine,
} = require('../dist/src/engines/test/AdaptiveAssessmentEngine')
const userId = randomUUID(),
  testId = randomUUID()
async function run() {
  await prisma.user.create({
    data: { id: userId, email: userId + '@example.invalid', password: 'test-only' },
  })
  await prisma.test.create({
    data: {
      id: testId,
      title: 'Adaptive fixture',
      mode: 'ADAPTIVE',
      maxAttempts: 40,
      questions: {
        create: Array.from({ length: 200 }, (_, order) => ({
          order,
          type: 'MCQ',
          difficulty: (order % 21) / 20,
          text: 'Question ' + order + ' Which choice is correct?',
          options: {
            create: Array.from({ length: 4 }, (_, i) => ({
              order: i,
              text: 'Choice ' + i,
              isCorrect: i === 0,
            })),
          },
        })),
      },
    },
  })
  const timings = []
  let startBytes
  for (let i = 0; i < 25; i++) {
    const response = await new Promise((resolve, reject) =>
      startTest(
        { params: { id: testId }, user: { userId }, body: {} },
        {
          status() {
            return this
          },
          json: resolve,
        },
        reject
      )
    )
    assert.equal(response.status, 'success')
    startBytes = Buffer.byteLength(JSON.stringify(response))
    const { attempt_id: attemptId, questions } = response.data
    let question = questions[0]
    for (let j = 0; j < 10; j++) {
      const start = performance.now()
      const step = await engine.processAdaptiveStep({
        attemptId,
        userId,
        testId,
        questionId: question.id,
        selectedOptionId: question.options[j % 2].id,
        draftRevision: j,
      })
      if (i >= 5) timings.push(performance.now() - start)
      question = step.nextQuestion
      assert.ok(question)
    }
    await prisma.testResult.update({ where: { id: attemptId }, data: { status: 'ABANDONED' } })
  }
  timings.sort((a, b) => a - b)
  const percentile = p => Number(timings[Math.ceil(timings.length * p) - 1].toFixed(2))
  console.log(
    JSON.stringify({
      startBytes,
      steps: timings.length,
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
    })
  )
}
run()
  .finally(async () => {
    await prisma.testResult.deleteMany({ where: { userId, testId } })
    await prisma.$executeRaw`DELETE FROM tests WHERE id=${testId}`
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
