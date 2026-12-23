// Run against a migrated, disposable local PostgreSQL database only.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const url = new URL(process.env.DATABASE_URL)
assert.equal(process.env.NODE_ENV, 'test')
assert.ok(['postgres:', 'postgresql:'].includes(url.protocol))
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && !url.search)
assert.match(url.pathname, /^\/(test_db|engine_ci|[a-z0-9_]+_test)$/)
assert.ok(!process.env.DATABASE_URL_REPLICA)
assert.notEqual(process.env.REDIS_ENABLED, 'true')

const { prisma } = require('../dist/src/prismaClient')
const { testScoringService } = require('../dist/src/services/TestScoringService')
const { jobQueueService } = require('../dist/src/services/JobQueueService')
const { aiTestService } = require('../dist/src/services/AITestService')
const { webSocketService } = require('../dist/src/services/WebSocketService')
const {
  commitSubjectiveGrade,
  gradeSubmittedAnswer,
  deferSubjectiveGrade,
} = require('../dist/src/services/subjectiveGrading')
const { MANUAL_REVIEW } = require('../dist/src/services/assessmentPolicy')

const userId = randomUUID()
const testId = randomUUID()
const jobs = []
const events = []
// Keep PostgreSQL and the production scoring and queue handlers real. Isolate external services.
testScoringService.handlePostTestEvents = async () => {}
jobQueueService.addAIJob = async job => jobs.push(job)
webSocketService.notifyUser = (id, name, event) => {
  assert.equal(id, userId)
  if (name === 'subjective_grade_completed') events.push(event)
}
aiTestService.gradeSubjectiveAnswer = async () => {
  throw Error('Unexpected model request')
}

async function verify() {
  await prisma.user.create({
    data: { id: userId, email: userId + '@example.invalid', password: 'test-only' },
  })
  await prisma.test.create({
    data: {
      id: testId,
      title: 'Grading integration',
      timeLimit: 1,
      mode: 'PRACTICE',
      negativeMarks: 2,
      totalMarks: 999,
      passingScore: 45,
    },
  })
  const { id: sectionId } = await prisma.testSection.create({
    data: { testId, title: 'Choose two', maxQuestionsToAttempt: 2 },
  })
  const written = []
  for (const order of [0, 1, 2]) {
    written.push(
      await prisma.question.create({
        data: {
          testId,
          sectionId,
          order,
          type: 'SUBJECTIVE',
          text: 'Prompt ' + order,
          points: order === 2 ? 8 : 10,
          tags: [],
        },
      })
    )
  }
  const objective = await prisma.question.create({
    data: {
      testId,
      order: 3,
      text: 'Multiple choice',
      points: 5,
      type: 'MCQ',
      tags: [],
      options: { create: [{ text: 'Correct', isCorrect: true }, { text: 'Wrong' }] },
    },
    include: { options: true },
  })
  const [a, b, excluded] = written
  const answers = {
    [excluded.id]: 'over cap',
    [b.id]: 'second',
    [a.id]: 'first',
    [objective.id]: objective.options.find(o => !o.isCorrect).id,
  }
  const start = async (attemptNumber, seconds) =>
    prisma.testResult.create({
      data: {
        userId,
        testId,
        attemptNumber,
        score: 0,
        totalPoints: 0,
        percentage: 0,
        passed: false,
        timeTaken: 0,
        startedAt: new Date(Date.now() - seconds * 1000),
      },
    })
  const submit = attempt =>
    testScoringService.scoreAndSubmitTest({ userId, testId, attemptId: attempt.id, answers })
  const timed = await start(1, 90)
  const request = {
    userId,
    testId,
    testResultId: timed.id,
    questionId: a.id,
    answerText: answers[a.id],
  }
  await assert.rejects(gradeSubmittedAnswer(request), { statusCode: 404 })
  const duplicate = await Promise.all([submit(timed), submit(timed)])
  assert.equal(duplicate.filter(x => x.isDuplicate).length, 1)
  assert.equal(jobs.length, 2)
  for (const job of jobs)
    assert.deepEqual(Object.keys(job.params).sort(), ['questionId', 'testId', 'testResultId'])
  const { questionResults, result } = duplicate[0]
  assert.equal(result.status, 'TIMEOUT')
  assert.equal(result.totalPoints, 25)
  assert.equal(questionResults[2].grading_status, 'excluded')
  assert.equal(questionResults[3].marks_obtained, -2)
  for (const [change, statusCode] of [
    [{ userId: randomUUID() }, 404],
    [{ testId: randomUUID() }, 404],
    [{ questionId: objective.id }, 404],
    [{ answerText: 'replacement' }, 409],
    [{ questionId: excluded.id, answerText: 'over cap' }, 409],
  ])
    await assert.rejects(gradeSubmittedAnswer({ ...request, ...change }), { statusCode })

  // Simulate workers in distinct processes, bypassing the process-local promise cache.
  const rows = await prisma.testAttemptAnswer.findMany({ where: { testResultId: timed.id } })
  const write = (question, score) => {
    const answer = rows.find(row => row.questionId === question.id)
    return commitSubjectiveGrade(
      { answer, question, result, text: answer.textAnswer },
      { score, maxPoints: question.points, feedback: 'Feedback ' + score }
    )
  }
  const winners = (await Promise.all([write(a, 7), write(b, 9), write(a, 7), write(b, 9)])).filter(
    Boolean
  )
  assert.deepEqual(winners.map(w => w.gradeRevision).sort(), [2, 3])
  await deferSubjectiveGrade(timed.id, a.id)
  const replay = await gradeSubmittedAnswer(request)
  assert.equal(replay.newTotalScore, 10)
  assert.equal(replay.percentage, 40)
  assert.equal(replay.passed, false)
  assert.equal(replay.marksObtained, 7)
  assert.equal(replay.gradeRevision, 3)
  assert.equal(replay.feedback, 'Feedback 7')
  assert.equal((await submit(timed)).result.score, 10)
  assert.equal(jobs.length, 2)

  const regular = await start(2, 5)
  await submit(regular)
  const next = { ...request, testResultId: regular.id }
  aiTestService.gradeSubjectiveAnswer = async () => ({
    score: 0,
    requiresReview: true,
    feedback: 'offline',
  })
  await assert.rejects(gradeSubmittedAnswer(next), { statusCode: 503 })
  const waiting = await prisma.testAttemptAnswer.findFirstOrThrow({
    where: { testResultId: regular.id, questionId: a.id },
  })
  assert.equal(waiting.aiFeedback, MANUAL_REVIEW)
  assert.equal(waiting.isCorrect, null)
  assert.equal(events.length, 0)

  let calls = 0
  aiTestService.gradeSubjectiveAnswer = async (prompt, text, maxPoints) => {
    calls++
    assert.equal(maxPoints, 10)
    assert.equal(prompt, text === 'first' ? a.text : b.text)
    await new Promise(resolve => setTimeout(resolve, 30))
    return { score: text === 'first' ? 7 : 9, feedback: 'Assessed', rubric: [{ name: 'Accuracy' }] }
  }
  await Promise.all([
    jobQueueService.processAIJobData(jobs[2]),
    gradeSubmittedAnswer(next),
    gradeSubmittedAnswer(next),
    jobQueueService.processAIJobData(jobs[3]),
  ])
  assert.equal(calls, 2)
  assert.deepEqual(events.map(e => e.gradeRevision).sort(), [2, 3])
  const final = await gradeSubmittedAnswer(next)
  assert.equal(final.newTotalScore, 14)
  assert.equal(final.percentage, 56)
  assert.equal(final.passed, true)
  assert.equal(calls, 2)
  assert.equal(events.length, 2)
  console.log(
    'Passed grading checks for duplicate submits, eligibility, caps, concurrent grades, timeout, review, queue and HTTP retries'
  )
}

verify()
  .finally(async () => {
    try {
      // Delete only the generated fixtures. Cascades cover their answers and options.
      await prisma.$executeRaw`DELETE FROM tests WHERE id = ${testId}`
      await prisma.$executeRaw`DELETE FROM users WHERE id = ${userId}`
    } finally {
      await prisma.$disconnect()
    }
  })
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
