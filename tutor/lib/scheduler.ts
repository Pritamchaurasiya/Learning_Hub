export type Memory = {
  repetitions: number
  ease: number
  interval_days: number
  difficulty: number
}
export const initial: Memory = { repetitions: 0, ease: 2.5, interval_days: 0, difficulty: 1 }
// SM-2 with a short relearning step. Time influences ease, never the grade.
export function schedule(card: Memory, correct: boolean, elapsed: number) {
  const quality = correct ? (elapsed <= 15000 ? 5 : elapsed <= 45000 ? 4 : 3) : 1
  const miss = 5 - quality
  const ease = Math.max(1.3, Math.min(3, card.ease + 0.1 - miss * (0.08 + miss * 0.02)))
  const repetitions = correct ? card.repetitions + 1 : 0
  const interval_days = !correct
    ? 0
    : repetitions === 1
      ? 1
      : repetitions === 2
        ? 6
        : Math.min(365, Math.round(card.interval_days * ease))
  const difficulty = Math.max(0, Math.min(2, card.difficulty + (quality >= 4 ? 1 : -1)))
  return { ease, repetitions, interval_days, difficulty, delay: interval_days * 86400000 || 600000 }
}
