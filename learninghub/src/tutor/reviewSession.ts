import type { ReviewCard } from './review'
import { z } from 'zod'

export type ReviewSession = {
  ids: string[]
  index: number
  correct: number
  incorrect: number
  skipped: number
}

const checkpointSchema = z
  .object({
    session: z.object({
      ids: z.array(z.string().uuid()).min(1).max(10),
      index: z.number().int().min(0).max(9),
      correct: z.number().int().nonnegative(),
      incorrect: z.number().int().nonnegative(),
      skipped: z.number().int().nonnegative(),
    }),
    choice: z.number().int().min(0).max(3).optional(),
    savedAt: z.number().int().nonnegative(),
  })
  .refine(
    ({ session: s, choice }) =>
      s.index < s.ids.length &&
      new Set(s.ids).size === s.ids.length &&
      s.correct + s.incorrect + s.skipped === s.index + Number(choice !== undefined) &&
      s.skipped <= s.index
  )
export type ReviewCheckpoint = z.infer<typeof checkpointSchema>
const storagePrefix = 'learninghub-review-session-v1:'
function storageKey(owner?: string) {
  return `${storagePrefix}${owner ? `account:${owner}` : 'device'}`
}

export function readCheckpoint(owner?: string, now = Date.now()): ReviewCheckpoint | undefined {
  try {
    const raw = sessionStorage.getItem(storageKey(owner))
    if (!raw) return undefined
    const parsed = checkpointSchema.safeParse(JSON.parse(raw))
    if (!parsed.success || parsed.data.savedAt > now || now - parsed.data.savedAt > 86_400_000) {
      clearCheckpoint(owner)
      return undefined
    }
    return parsed.data
  } catch {
    return undefined
  }
}

export function writeCheckpoint(owner: string | undefined, checkpoint: ReviewCheckpoint): boolean {
  try {
    sessionStorage.setItem(storageKey(owner), JSON.stringify(checkpointSchema.parse(checkpoint)))
    return true
  } catch {
    return false
  }
}

export function clearCheckpoint(owner?: string) {
  try {
    sessionStorage.removeItem(storageKey(owner))
  } catch {
    /* Storage can be disabled. */
  }
}

export function reconcileCheckpoint(
  checkpoint: ReviewCheckpoint,
  cards: ReviewCard[],
  now: number
) {
  let { session, choice } = checkpoint
  while (session.index < session.ids.length) {
    const card = cards.find(c => c.id === session.ids[session.index])
    if (card && (choice !== undefined || card.due <= now)) break
    if (choice !== undefined) {
      session = advanceReviewSession(session, cards, now)
      choice = undefined
    } else {
      const next = advanceReviewSession(session, cards, now)
      session = { ...next, skipped: next.skipped + 1 }
    }
  }
  return { ...checkpoint, session, choice }
}

export function startReviewSession(cards: ReviewCard[], now: number): ReviewSession {
  const ids = cards
    .filter(c => c.due <= now)
    .sort((a, b) => a.due - b.due || a.id.localeCompare(b.id))
    .slice(0, 10)
    .map(c => c.id)
  return { ids, index: 0, correct: 0, incorrect: 0, skipped: 0 }
}

export function advanceReviewSession(session: ReviewSession, cards: ReviewCard[], now: number) {
  let index = session.index + 1
  let skipped = session.skipped
  while (index < session.ids.length) {
    const card = cards.find(c => c.id === session.ids[index])
    if (card && card.due <= now) break
    index++
    skipped++
  }
  return { ...session, index, skipped }
}
