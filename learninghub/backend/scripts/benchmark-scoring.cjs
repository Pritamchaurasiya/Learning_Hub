// Run after tsc. Only the calculation of the maximum score is timed.
const assert = require('node:assert/strict')
const { performance } = require('node:perf_hooks')
const { compilePaper } = require('../dist/src/services/assessmentPolicy')
const { createSeededRng } = require('../dist/src/utils/testsHelper')

function previous(questions, sections) {
  let total = 0
  for (const s of sections) {
    const group = questions.filter(q => q.sectionId === s.id)
    if (s.maxQuestionsToAttempt && s.maxQuestionsToAttempt < group.length) {
      total += group
        .map(q => q.points)
        .sort((a, b) => b - a)
        .slice(0, s.maxQuestionsToAttempt)
        .reduce((sum, x) => sum + x, 0)
    } else {
      total += group.reduce((sum, q) => sum + q.points, 0)
    }
  }
  return total + questions.filter(q => !q.sectionId).reduce((sum, q) => sum + q.points, 0)
}

function median(samples) {
  return samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)]
}

const rng = createSeededRng('assessment-benchmark-v1')
const results = []
for (const [size, count, limit] of [
  [500, 20, 5],
  [5000, 100, 10],
  [20000, 200, 20],
]) {
  const sections = Array.from({ length: count }, (_, i) => ({
    id: 'section-' + i,
    maxQuestionsToAttempt: limit,
  }))
  const questions = Array.from({ length: size }, () => ({
    points: 1 + Math.floor(20 * rng()),
    sectionId: sections[Math.floor(rng() * (count + 1))]?.id ?? null,
  }))
  const expected = previous(questions, sections)
  const samples = [[], []]
  const methods = [
    () => previous(questions, sections),
    () => compilePaper(questions, sections).totalPoints,
  ]
  for (let i = 0; i < 35; i++) {
    for (const j of i % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now()
      const value = methods[j]()
      const elapsed = performance.now() - start
      assert.equal(value, expected)
      if (i >= 10) samples[j].push(elapsed)
    }
  }
  const [before, after] = samples.map(median)
  results.push({
    questions: size,
    sections: count,
    limit,
    previousMs: before.toFixed(3),
    compiledMs: after.toFixed(3),
    speedup: (before / after).toFixed(1),
  })
}
console.table(results)
