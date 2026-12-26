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
const { recommendationService } = require('../dist/src/services/RecommendationService')
const { invalidateProgress } = require('../dist/src/services/assessmentProgress')
const { rankPractice } = require('../dist/src/services/practiceRanking')
const examId = randomUUID(),
  other = randomUUID(),
  countryId = randomUUID(),
  userId = randomUUID(),
  beginner = randomUUID()
const testIds = []
async function paper(title, tags, extras = {}) {
  const id = randomUUID()
  testIds.push(id)
  return prisma.test.create({
    data: {
      id,
      title,
      examId,
      mode: 'PRACTICE',
      ...extras,
      questions: {
        create: tags.map((group, order) => ({
          order,
          type: 'MCQ',
          tags: group,
          text: 'Question ' + order,
          options: {
            create: [
              { text: 'One', isCorrect: true, order: 0 },
              { text: 'Two', isCorrect: false, order: 1 },
            ],
          },
        })),
      },
    },
    include: { questions: true },
  })
}
const record = (p, status, answers = []) =>
  prisma.testResult.create({
    data: {
      userId,
      testId: p.id,
      status,
      completedAt: status === 'IN_PROGRESS' ? null : new Date(),
      score: 0,
      percentage: 0,
      passed: false,
      totalPoints: 3,
      timeTaken: 60,
      attemptNumber: 1,
      attemptAnswers: {
        create: answers.map((value, i) => ({
          questionId: p.questions[i].id,
          selectedOptions: ['answer'],
          isCorrect: value,
          aiFeedback: value === null ? 'Grading in progress by AI worker...' : null,
        })),
      },
    },
  })
async function verify() {
  await prisma.country.create({ data: { id: countryId, code: countryId, name: 'Fixture' } })
  await prisma.exam.createMany({
    data: [examId, other].map(id => ({ id, countryId, name: 'Test', slug: id })),
  })
  await prisma.user.createMany({
    data: [userId, beginner].map(id => ({
      id,
      email: id + '@example.invalid',
      password: 'test-only',
    })),
  })
  await prisma.userExamPreference.create({ data: { userId, examId, subjectIds: [] } })
  const source = await paper('Evidence', Array(3).fill(['Algebra']), { maxAttempts: 1 })
  const easy = await paper('First steps', [['Reading']], { difficulty: 'EASY' })
  for (let i = 0; i < 22; i++) await paper('Other ' + i, [['History'], ['Reading']])
  const target = await paper('Remediation', [['Algebra', 'Algebra'], ['Algebra']])
  const duplicate = await paper('Mixed', [['irrelevant', 'algebra', 'Algebra'], ['Reading']])
  const foreign = await paper('Foreign', [['Algebra']], { examId: other })
  await paper('Contest', [['Algebra']], { mode: 'CONTEST' })
  await paper('Unpublished', [['Algebra']], { isPublished: false })
  await paper('Deleted', [['Algebra']], { deletedAt: new Date() })
  await paper('Empty', [])
  await record(await paper('Resume', [['Algebra']]), 'IN_PROGRESS')
  await record(
    await paper('Provisional', Array(4).fill(['Reading']), { maxAttempts: 1 }),
    'COMPLETED',
    [false, false, false, null]
  )
  const list = (limit, exam) => recommendationService.getNextTestRecommendation(userId, limit, exam)
  assert.equal((await list(1))[0].testId, easy.id)
  await record(source, 'COMPLETED', [true, false, false])
  await invalidateProgress(userId)
  const [first] = await list(1)
  assert.equal(first.testId, target.id)
  assert.deepEqual(first.evidence, { topic: 'Algebra', correct: 1, attempts: 3 })
  assert.equal(first.matchingQuestionCount, 2)
  const top = await list(3, examId)
  assert.deepEqual(
    top.map(x => x.testId),
    [target.id, duplicate.id, easy.id]
  )
  assert.equal(top[1].matchScore, 50)
  assert.equal(top[1].matchingQuestionCount, 1)
  assert.equal(top[2].evidence, null)
  assert.deepEqual(await rankPractice(userId, examId, 3), top)
  assert.equal((await list(1, other))[0].testId, foreign.id)
  assert.equal((await list(1, other))[0].evidence, null)
  assert.equal(
    (await recommendationService.getNextTestRecommendation(beginner, 1, examId))[0].testId,
    easy.id
  )
  assert.deepEqual(await list(1, randomUUID()), [])
  console.log(
    'Passed ranking beyond first 20, deduplication, eligibility, provisional grades, empty catalogue, cold start, cache isolation and invalidation.'
  )
}
verify()
  .finally(async () => {
    await prisma.$executeRaw`DELETE FROM tests WHERE id=ANY(${testIds}::text[])`
    await prisma.$executeRaw`DELETE FROM users WHERE id=ANY(${[userId, beginner]}::text[])`
    await prisma.$executeRaw`DELETE FROM exams WHERE "countryId"=${countryId}`
    await prisma.country.deleteMany({ where: { id: countryId } })
    await prisma.$disconnect()
  })
  .then(
    () => process.exit(0),
    err => {
      console.error(err)
      process.exit(1)
    }
  )
