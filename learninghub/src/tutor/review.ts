import { z } from 'zod'
import type { Turn } from './study'

const quiz = z.object({
  prompt: z.string().min(1).max(450),
  choices: z.array(z.string().min(1).max(160)).length(4),
  correct: z.number().int().min(0).max(3),
  hint: z.string().max(250),
  why: z.string().max(600),
})
const card = z.object({
  id: z.string().uuid(),
  quiz,
  due: z.number().int().nonnegative(),
  step: z.number().int().min(0).max(4),
})
export const reviewCards = z.array(card).max(100)
export const reviewSnapshot = z.object({
  owner: z.string().min(1).max(128),
  revision: z.number().int().nonnegative(),
  cards: reviewCards,
})
export type ReviewSnapshot = z.infer<typeof reviewSnapshot>
export type ReviewCard = z.infer<typeof card>
const key = 'learninghub-tutor-review-v1'
const day = 86_400_000
const intervals = [1, 3, 7, 14, 30]

export function loadReviews(): ReviewCard[] {
  const raw = localStorage.getItem(key)
  if (!raw) return []
  const result = reviewCards.safeParse(JSON.parse(raw))
  if (!result.success) throw new Error('Saved reviews could not be read.')
  return result.data
}

export function saveReviews(list: ReviewCard[]) {
  localStorage.setItem(key, JSON.stringify(reviewCards.parse(list)))
}

// Import is additive. The account copy wins when the same card exists on both devices.
export function importReviews(account: ReviewCard[], device: ReviewCard[]) {
  const result = [...account]
  for (const item of device) {
    if (
      result.some(
        c =>
          c.id === item.id ||
          (c.quiz.prompt === item.quiz.prompt &&
            JSON.stringify(c.quiz.choices) === JSON.stringify(item.quiz.choices))
      )
    )
      continue
    if (result.length >= 100) throw new Error('Review limit reached. Remove a card first.')
    result.push(item)
  }
  return result
}

export function addReview(list: ReviewCard[], turn: Turn, now: number, id: string) {
  const q = quiz.parse(turn.quiz)
  if (
    list.some(
      c =>
        c.quiz.prompt === q.prompt && JSON.stringify(c.quiz.choices) === JSON.stringify(q.choices)
    )
  )
    return list
  if (list.length >= 100) throw new Error('Review limit reached. Remove a card first.')
  return [...list, card.parse({ id, quiz: q, due: now, step: 0 })]
}

export function gradeReview(c: ReviewCard, correct: boolean, now: number): ReviewCard {
  if (!correct) return { ...c, step: Math.max(0, c.step - 1), due: now + 600_000 }
  return { ...c, step: Math.min(4, c.step + 1), due: now + intervals[c.step] * day }
}
