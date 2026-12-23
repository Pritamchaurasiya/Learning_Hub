import { z } from 'zod'
import { lessonById } from './catalog'
export const lessonId = z
  .string()
  .max(80)
  .refine((id) => lessonById.has(id))
export const sessionBody = z.strictObject({ ticket: z.string().min(20).max(1600).optional() })
export const practiceBody = z.strictObject({ lesson: lessonId })
export const answerBody = z.strictObject({
  attempt: z.string().min(20).max(1600),
  choice: z.number().int().min(0).max(2),
})
export const query = z.strictObject({ q: z.string().trim().min(1).max(120) })
export type Challenge = {
  prompt: string
  choices: string[]
  hint: string
  attempt: string
  difficulty: number
  expiresAt: string
}
export type Grade = {
  correct: boolean
  solution: string
  answer: string
  difficulty: number
  dueAt: string
}
export type Plan = {
  cards: { lesson: string; difficulty: number; dueAt: string; revision: number }[]
  streak: number
  answered: number
  correct: number
  suggested: string
}
export type SearchHit = { id: string; title: string }
