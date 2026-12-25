import type { Prisma } from '@prisma/client'

/** A section counts the first K answered questions in paper order. Its maximum is
 * the sum of its K highest point values, regardless of which ones were attempted.
 * Keep only those K values, with the smallest at the root. */
class SectionMaximum {
  private readonly heap: number[] = []
  total = 0

  constructor(readonly limit: number) {}

  offer(points: number) {
    const heap = this.heap
    if (heap.length < this.limit) {
      this.total += points
      let i = heap.length
      while (i > 0) {
        const parent = (i - 1) >>> 1
        if (heap[parent] <= points) break
        heap[i] = heap[parent]
        i = parent
      }
      heap[i] = points
      return
    }

    if (points <= heap[0]) return
    this.total += points - heap[0]
    let i = 0
    while (2 * i + 1 < heap.length) {
      let child = 2 * i + 1
      if (child + 1 < heap.length && heap[child + 1] < heap[child]) child++
      if (heap[child] >= points) break
      heap[i] = heap[child]
      i = child
    }
    heap[i] = points
  }
}

type Section = { id: string; maxQuestionsToAttempt: number | null }
type Question = { points: number; sectionId: string | null }

// Build once before locking the student's attempt. Uncapped questions need no heap.
export function compilePaper(questions: readonly Question[], sections: readonly Section[] = []) {
  const caps = new Map<string, number>()
  const maxima = new Map<string, SectionMaximum>()
  for (const { id, maxQuestionsToAttempt: limit } of sections) {
    if (limit && limit > 0) {
      caps.set(id, limit)
      maxima.set(id, new SectionMaximum(limit))
    }
  }
  let totalPoints = 0
  for (const question of questions) {
    const section = question.sectionId && maxima.get(question.sectionId)
    if (section) section.offer(question.points)
    else totalPoints += question.points
  }
  for (const section of maxima.values()) totalPoints += section.total
  return { totalPoints, caps }
}

// Always recompute from raw marks, never from an already penalized result.
export function scoreSummary(
  raw: number,
  totalPoints: number,
  passingScore: number,
  timedOut: boolean
) {
  const credit = timedOut ? Math.floor(raw * 0.75) : raw
  const score = Math.max(0, Math.min(totalPoints, credit))
  // Multiply first so an exact pass like 29/100 does not round down to 28.999…
  const percentage = totalPoints > 0 ? (score * 100) / totalPoints : 0
  return { score, percentage, passed: totalPoints > 0 && percentage >= passingScore }
}

// Scientific notation and signed decimals are valid. Never join unrelated numbers
// from an explanation or convert a blank answer to zero.
// Match the exponent form first. Neither branch uses nested repetitions.
const decimal = /[+-]?(?:\d+\.\d*|\.\d+|\d+)[eE][+-]?\d+|[+-]?(?:\d+\.\d*|\.\d+|\d+)/g

export function validNumericalAnswer(value: string) {
  return !!value && Number.isFinite(Number(value)) && value.match(decimal)?.[0] === value
}

export function numericalMatch(
  submitted: string[],
  key: string | undefined,
  explanation?: string | null
) {
  if (submitted.length !== 1) return false
  const value = submitted[0].trim()
  if (!validNumericalAnswer(value)) return false
  const numbers = (key ?? explanation ?? '').match(decimal)
  if (numbers?.length !== 1) return false
  const target = Number(numbers[0])
  const answer = Number(value)
  if (!Number.isFinite(target) || !Number.isFinite(answer)) return false
  const tolerance = Math.max(0.001, Math.abs(target) * 0.01)
  return Math.abs(answer - target) <= tolerance + Number.EPSILON * Math.max(1, Math.abs(target))
}

export const PENDING_GRADE = 'Grading in progress by AI worker...'
export const MANUAL_REVIEW = 'Automatic grading unavailable. Needs manual review.'
export const gradeableFeedback = [PENDING_GRADE, MANUAL_REVIEW]
export const unresolvedAnswer = { isCorrect: null, aiFeedback: { in: gradeableFeedback } }
export const finalAssessment = {
  status: { in: ['COMPLETED', 'TIMEOUT'] },
  completedAt: { not: null },
  attemptAnswers: { none: unresolvedAnswer },
} satisfies Prisma.TestResultWhereInput
export const markedAnswer = {
  isCorrect: { not: null },
  OR: [{ selectedOptions: { isEmpty: false } }, { textAnswer: { not: '' } }],
} satisfies Prisma.TestAttemptAnswerWhereInput

// Persisted feedback also identifies unresolved answers on pre-existing attempts.
export function gradingStatus(isCorrect: boolean | null, feedback?: string | null) {
  if (isCorrect !== null) return undefined
  if (feedback === PENDING_GRADE) return 'pending'
  if (feedback === MANUAL_REVIEW) return 'review'
  if (feedback?.startsWith('Exceeded section attempt limit of ')) return 'excluded'
  return undefined
}
