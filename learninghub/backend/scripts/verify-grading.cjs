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
  getGradeSnapshot,
  deferSubjectiveGrade,
} = require('../dist/src/services/subjectiveGrading')
const { claimGradeTasks, releaseGradeTask } = require('../dist/src/services/gradeTasks')
const { runGradingBatch } = require('../dist/src/jobs/gradingJob')
const { MANUAL_REVIEW } = require('../dist/src/services/assessmentPolicy')

const { historyPage } = require('../dist/src/services/assessmentHistory')
const { getStudyPlan } = require('../dist/src/services/studyPlan')
const { recentTopics } = require('../dist/src/services/assessmentProgress')
const { userAnalyticsService } = require('../dist/src/services/UserAnalyticsService')
const userId = randomUUID()
const objectiveId = randomUUID()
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
  assert.equal(
    await prisma.subjectiveGradeTask.count(),
    0,
    'Use an isolated database without outstanding work'
  )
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
          tags: ['Systems'],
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
      tags: ['Systems'],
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
  assert.equal(jobs.length, 0)
  const countTasks = () =>
    prisma.subjectiveGradeTask.count({ where: { answer: { testResult: { testId } } } })
  assert.equal(await countTasks(), 2)
  const metrics = async (attempts, correct, xp) => {
    const topics = await prisma.topicPerformance.findMany({ where: { userId } })
    assert.equal(topics.length, attempts ? 1 : 0)
    if (attempts) {
      const [topic] = topics
      assert.equal(topic.topicName, 'Systems')
      assert.equal(topic.totalAttempts, attempts)
      assert.equal(topic.correctAnswers, correct)
      assert.equal(topic.accuracy, Math.round((10000 * correct) / attempts) / 100)
    }
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).xp, xp)
  }
  await metrics(0, 0, 0)
  const history = (options = {}, owner = userId) =>
    prisma.$transaction(tx => historyPage(tx, owner, { size: 2, view: 'ALL', ...options }), {
      isolationLevel: 'RepeatableRead',
    })
  const open = await history()
  assert.equal(open.page.graded, 0)
  assert.equal(open.page.pending, 1)
  assert.equal(open.page.waiting, 1)
  assert.equal(open.page.average, null)
  assert.deepEqual(open.page.trend, [])
  assert.deepEqual(await history({ revision: open.page.revision }), { unchanged: true })
  assert.deepEqual((await history({ view: 'FAILED' })).ids, [])
  assert.deepEqual((await history({ view: 'WAITING' })).ids, [timed.id])
  await assert.rejects(history({ after: timed.id }, randomUUID()), { statusCode: 400 })
  const provisional = await getStudyPlan(userId)
  assert.equal(provisional.testsGraded, 0)
  assert.equal(provisional.testsPending, 1)
  assert.equal(provisional.recentTests[0].score, null)
  assert.equal(provisional.recentTests[0].passed, null)
  assert.equal(provisional.recentTests[0].gradingStatus, 'pending')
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
  const leases = (
    await Promise.all([claimGradeTasks(), claimGradeTasks(), claimGradeTasks()])
  ).flat()
  assert.equal(leases.length, 2)
  assert.equal(new Set(leases.map(l => l.answerId)).size, 2)
  await assert.rejects(gradeSubmittedAnswer(request), { statusCode: 409 })
  const old = leases.find(l => l.questionId === a.id)
  // Expire one lease, simulating an instance stopping between claim and commit.
  const expire = answerId =>
    prisma.subjectiveGradeTask.update({ where: { answerId }, data: { availableAt: new Date(0) } })
  await expire(old.answerId)
  const [replacement] = await claimGradeTasks()
  assert.notEqual(replacement.leaseId, old.leaseId)
  assert.equal(await releaseGradeTask(old, true), 'superseded')
  const write = (
    question,
    score,
    lease = question.id === a.id ? replacement : leases.find(l => l.questionId === question.id)
  ) => {
    const answer = rows.find(row => row.questionId === question.id)
    return commitSubjectiveGrade(
      { answer, question, result, text: answer.textAnswer },
      { score, maxPoints: question.points, feedback: 'Feedback ' + score },
      lease
    )
  }
  const original = rows.find(row => row.questionId === a.id)
  // A rejected answer update rolls back consumption of the valid lease too.
  await assert.rejects(
    commitSubjectiveGrade(
      { answer: original, question: a, result, text: 'changed during evaluation' },
      { score: 0, maxPoints: 10, feedback: 'stale' },
      replacement
    ),
    { statusCode: 409 }
  )
  const retained = await prisma.subjectiveGradeTask.findUniqueOrThrow({
    where: { answerId: original.id },
  })
  assert.equal(retained.leaseId, replacement.leaseId)
  assert.equal(await write(a, 0, old), null)
  assert.equal(await countTasks(), 2)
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
  assert.equal(await countTasks(), 0)

  await metrics(3, 2, 0)
  const released = await history({ revision: open.page.revision })
  assert.equal(released.page.pending, 0)
  assert.equal(released.page.average, 40)
  assert.equal(released.page.trend[0].percentage, 40)
  const regular = await start(2, 5)
  await submit(regular)
  const next = { ...request, testResultId: regular.id }
  // Editing a published test must not silently change already-submitted marking instructions.
  await prisma.test.update({ where: { id: testId }, data: { passingScore: 99 } })
  await prisma.question.update({ where: { id: a.id }, data: { points: 90, text: 'New prompt' } })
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

  await assert.rejects(getGradeSnapshot(randomUUID(), regular.id), { statusCode: 404 })
  const snapshot = await getGradeSnapshot(userId, regular.id)
  assert.deepEqual(snapshot.grades, [
    { questionId: a.id, isCorrect: null, marksObtained: 0, aiFeedback: MANUAL_REVIEW },
  ])
  const reviewTask = await prisma.subjectiveGradeTask.findUniqueOrThrow({
    where: { answerId: waiting.id },
  })
  assert.equal(reviewTask.availableAt, null)
  let calls = 0
  aiTestService.gradeSubjectiveAnswer = async (prompt, text, maxPoints) => {
    calls++
    assert.equal(maxPoints, 10)
    assert.equal(prompt, text === 'first' ? a.text : b.text)
    await new Promise(resolve => setTimeout(resolve, 30))
    return { score: text === 'first' ? 7 : 9, feedback: 'Assessed', rubric: [{ name: 'Accuracy' }] }
  }
  await Promise.all([
    jobQueueService.processAIJobData({ userId, operation: 'GRADE_SUBJECTIVE', params: next }),
    gradeSubmittedAnswer(next),
    gradeSubmittedAnswer(next),
    runGradingBatch(),
  ])
  assert.equal(calls, 2)
  assert.deepEqual(events.map(e => e.gradeRevision).sort(), [2, 3])
  const final = await gradeSubmittedAnswer(next)
  assert.equal(final.maxPoints, 10)
  const finished = await getGradeSnapshot(userId, regular.id)
  assert.equal(finished.gradeRevision, 3)
  assert.equal(finished.grades.length, 2)
  assert.equal(finished.newTotalScore, 14)
  assert.equal(final.newTotalScore, 14)
  assert.equal(final.percentage, 56)
  assert.equal(final.passed, true)
  assert.equal(calls, 2)
  assert.equal(events.length, 2)
  assert.equal(await countTasks(), 0)
  await metrics(6, 4, 25)
  const graded = await getStudyPlan(userId)
  assert.equal(graded.testsGraded, 2)
  assert.equal(graded.testsPassed, 1)
  assert.equal(graded.testsPending, 0)
  assert.deepEqual(await recentTopics(prisma, userId, [regular.id, timed.id]), [
    { topic: 'Systems', attempts: 6, correct: 4 },
  ])
  assert.deepEqual(await recentTopics(prisma, randomUUID(), [regular.id, timed.id]), [])
  const interrupted = await start(3, 5)
  await submit(interrupted)
  aiTestService.gradeSubjectiveAnswer = async () => {
    throw new Error('Temporary transport failure')
  }
  // The first failure schedules a retry. Repeated crashes must stop at the budget.
  assert.equal(await runGradingBatch(), 2)
  const scheduled = await prisma.subjectiveGradeTask.findMany({
    where: { answer: { testResultId: interrupted.id } },
  })
  assert.ok(scheduled.every(t => t.attempts === 1 && !t.leaseId && t.availableAt > new Date()))
  assert.equal(await runGradingBatch(), 0)
  for (let i = 0; i < 2; i++) {
    await Promise.all(scheduled.map(t => expire(t.answerId)))
    await runGradingBatch()
  }
  assert.equal(await runGradingBatch(), 0)
  assert.equal(
    await prisma.testAttemptAnswer.count({
      where: { testResultId: interrupted.id, aiFeedback: MANUAL_REVIEW, isCorrect: null },
    }),
    2
  )
  const review = await getStudyPlan(userId)
  assert.equal(review.testsGraded, 2)
  assert.equal(review.testsAttempted, 3)
  assert.equal(review.testsPending, 0)
  assert.equal(review.recentTests[0].gradingStatus, 'review')
  await metrics(6, 4, 25)
  const immediate = await start(4, 5)
  const submitObjective = () =>
    testScoringService.scoreAndSubmitTest({
      userId,
      testId,
      attemptId: immediate.id,
      answers: { [objective.id]: objective.options.find(o => o.isCorrect).id },
    })
  await Promise.all([submitObjective(), submitObjective()])
  await metrics(7, 5, 25)
  const trend = await userAnalyticsService.getAccuracyTrend(userId)
  assert.equal(
    trend.reduce((sum, day) => sum + day.testsCompleted, 0),
    3
  )
  // Two different attempts can finalize together. Each duplicate must replay its saved result.
  const paper = await prisma.test.create({
    data: {
      id: objectiveId,
      title: 'Objective integration',
      timeLimit: 10,
      totalMarks: 5,
      passingScore: 80,
      mode: 'PRACTICE',
      questions: {
        create: [
          {
            type: 'MCQ',
            order: 0,
            text: 'Perfect',
            tags: ['Systems'],
            points: 5,
            options: { create: [{ text: 'Yes', isCorrect: true }, { text: 'No' }] },
          },
        ],
      },
    },
    include: { questions: { include: { options: true } } },
  })
  const [only] = paper.questions
  const parallel = await Promise.all(
    [1, 2].map(attemptNumber =>
      prisma.testResult.create({
        data: {
          userId,
          testId: objectiveId,
          attemptNumber,
          score: 0,
          totalPoints: 0,
          percentage: 0,
          passed: false,
          timeTaken: 0,
        },
      })
    )
  )
  const full = attempt =>
    testScoringService.scoreAndSubmitTest({
      userId,
      testId: objectiveId,
      attemptId: attempt.id,
      answers: { [only.id]: only.options.find(option => option.isCorrect).id },
    })
  const races = await Promise.all(parallel.flatMap(attempt => [full(attempt), full(attempt)]))
  assert.equal(races.filter(result => result.isDuplicate).length, 2)
  assert.ok(races.every(result => result.result.percentage === 100))
  await metrics(9, 7, 175)
  // Start times may be identical on a bulk import. A newer submission must
  // not move an older record onto the next page a second time.
  await prisma.testResult.updateMany({
    where: { userId },
    data: { startedAt: new Date('2026-01-02T01:00:00Z') },
  })
  const firstPage = await history()
  assert.equal(firstPage.page.total, 6)
  assert.equal(firstPage.page.graded, 5)
  assert.equal(firstPage.page.passed, 3)
  assert.equal(firstPage.page.waiting, 1)
  assert.equal(firstPage.page.pending, 0)
  assert.deepEqual((await history({ view: 'WAITING' })).ids, [interrupted.id])
  const passes = await history({ view: 'PASSED', size: 5 })
  assert.equal(passes.ids.length, 3)
  assert.equal(passes.page.trend.length, 3)
  assert.ok(passes.page.trend.every(point => point.passed))
  assert.equal((await history({ view: 'FAILED' })).ids.length, 2)
  assert.deepEqual(passes.topics, [{ topic: 'Systems', attempts: 9, correct: 7 }])
  const added = await start(5, 1)
  const nextPage = await history({ after: firstPage.page.next })
  const lastPage = await history({ after: nextPage.page.next })
  assert.deepEqual(
    [...firstPage.ids, ...nextPage.ids, ...lastPage.ids],
    [timed.id, regular.id, interrupted.id, immediate.id, ...parallel.map(row => row.id)]
      .sort()
      .reverse()
  )
  assert.equal(lastPage.page.next, null)
  assert.equal(lastPage.page.graded, 5)
  assert.equal((await history()).ids[0], added.id)
  console.log(
    'Passed history pagination, equal start times, concurrent inserts, user isolation, grading polls and server-side filters'
  )
  console.log(
    'Passed final-only progress, rewards, dashboard states, duplicate and topic isolation checks'
  )
  console.log(
    'Passed lease exclusion, stale writer fencing, durable recovery, retry limits and original policy checks'
  )
  console.log(
    'Passed grading checks for duplicate submits, eligibility, caps, concurrent grades, timeout, review, queue and HTTP retries'
  )
}

verify()
  .finally(async () => {
    try {
      // Delete only the generated fixtures. Cascades cover their answers and options.
      await prisma.$executeRaw`DELETE FROM tests WHERE id IN (${testId},${objectiveId})`
      await prisma.$executeRaw`DELETE FROM users WHERE id = ${userId}`
    } finally {
      await prisma.$disconnect()
    }
  })
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
