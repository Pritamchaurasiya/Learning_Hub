import type { ReviewCard } from './review'

export type ReviewSession = {
  ids: string[]
  index: number
  correct: number
  incorrect: number
  skipped: number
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
