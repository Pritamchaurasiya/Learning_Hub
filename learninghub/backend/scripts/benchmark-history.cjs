// Run after tsc on a disposable local database. Time the controller and JSON
// serialization together, excluding HTTP transit, TLS and browser rendering.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { performance } = require('node:perf_hooks')
const url = new URL(process.env.DATABASE_URL)
assert.equal(process.env.NODE_ENV, 'test')
assert.ok(['postgres:', 'postgresql:'].includes(url.protocol))
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && !url.search)
assert.match(url.pathname, /^\/(test_db|engine_ci|[a-z0-9_]+_test)$/)
assert.equal(process.env.DIRECT_URL, process.env.DATABASE_URL)
assert.ok(!process.env.DATABASE_URL_REPLICA)
assert.equal(process.env.REDIS_ENABLED, 'false')

const { prisma } = require('../dist/src/prismaClient')
const { PENDING_GRADE } = require('../dist/src/services/assessmentPolicy')
const { getTestAttempts } = require('../dist/src/controllers/testsController')
const userId = randomUUID()
const testId = randomUUID()
const count = 5000

function load(query) {
  return new Promise((resolve, reject) => {
    const start = performance.now()
    getTestAttempts(
      { user: { userId }, params: {}, query: { insights: 'true', ...query } },
      {
        setHeader() {},
        status() {
          return this
        },
        json(body) {
          const bytes = Buffer.byteLength(JSON.stringify(body))
          resolve({ data: body.data, bytes, ms: performance.now() - start })
        },
      },
      reject
    )
  })
}

async function run() {
  await prisma.user.create({
    data: { id: userId, email: userId + '@example.invalid', password: 'test-only' },
  })
  await prisma.test.create({
    data: {
      id: testId,
      title: 'History benchmark',
      mode: 'PRACTICE',
      timeLimit: 10,
      totalMarks: 5,
      questions: {
        create: Array.from({ length: 5 }, (_, order) => ({
          order,
          type: 'SUBJECTIVE',
          points: 1,
          text: 'Question ' + order,
          tags: ['Programming'],
        })),
      },
    },
  })
  await prisma.$executeRaw`
    INSERT INTO test_results
      (id,"userId","testId","attemptNumber",score,"totalPoints",percentage,passed,"timeTaken",status,"startedAt","completedAt","updatedAt")
    SELECT gen_random_uuid()::text, ${userId},${testId},i,i%6,5,(i%6)*20,(i%6)>=3,60,'COMPLETED',
       now()-i*interval '1 hour',now()-i*interval '1 hour'+interval '1 minute',now()
      FROM generate_series(1,${count}::int) as i`
  await prisma.$executeRaw`
    INSERT INTO test_attempt_answers
      (id,"testResultId","questionId","textAnswer","selectedOptions","isCorrect","aiFeedback","updatedAt")
    SELECT gen_random_uuid()::text,r.id,q.id,'Response','{}',
      CASE WHEN r."attemptNumber"=1 THEN NULL ELSE q."order" < r.score END,
      CASE WHEN r."attemptNumber"=1 THEN ${PENDING_GRADE} END,now()
      FROM test_results r JOIN questions q ON q."testId"=r."testId"
      WHERE r."userId"=${userId}`
  // Refresh planner statistics after the bulk load, before either path is timed.
  await prisma.$executeRaw`ANALYZE test_results`
  await prisma.$executeRaw`ANALYZE test_attempt_answers`
  const first = { pageSize: '12', view: 'ALL' }
  const { data: baseline } = await load({})
  const { data: page } = await load(first)
  assert.equal(baseline.results.length, count)
  assert.deepEqual(page.results, baseline.results.slice(0, 12))
  assert.equal(page.page.total, count)
  assert.equal(page.page.graded, count - 1)
  assert.equal(page.page.pending, 1)
  assert.equal(page.page.trend.length, 30)
  assert.deepEqual(page.topics, baseline.topics)
  const modes = [
    { name: 'Full list', query: {} },
    { name: 'First page', query: first },
    { name: 'Deep page', query: { ...first, after: baseline.results[count - 13].id } },
    { name: 'Unchanged poll', query: { ...first, revision: page.page.revision } },
  ]
  const samples = modes.map(() => [])
  for (let i = 0; i < 14; i++) {
    for (let j = 0; j < modes.length; j++) {
      const index = (i + j) % modes.length
      const { ms, bytes, data } = await load(modes[index].query)
      if (index === 2) assert.deepEqual(data.results, baseline.results.slice(-12))
      if (index === 3) assert.deepEqual(data, { unchanged: true })
      if (i >= 3) samples[index].push(ms)
      modes[index].bytes = bytes
    }
  }
  console.table(
    modes.map(({ name, bytes }, i) => ({
      name,
      bytes,
      medianMs: samples[i].sort((a, b) => a - b)[5].toFixed(2),
    }))
  )
}

run()
  .finally(async () => {
    try {
      await prisma.$executeRaw`DELETE FROM tests WHERE id=${testId}`
      await prisma.$executeRaw`DELETE FROM users WHERE id=${userId}`
    } finally {
      await prisma.$disconnect()
    }
  })
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
