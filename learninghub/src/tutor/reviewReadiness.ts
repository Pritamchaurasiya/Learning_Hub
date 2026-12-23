import type { ReviewCard } from './review'

export function reviewReadiness(cards: ReviewCard[], now: number) {
  const stages = { first: 0, building: 0, longer: 0 }
  for (const card of cards) {
    if (card.step === 0) stages.first++
    else if (card.step <= 2) stages.building++
    else stages.longer++
  }
  const due = cards
    .filter(card => card.due <= now)
    .sort((a, b) => a.step - b.step || a.due - b.due || a.id.localeCompare(b.id))
  return { stages, dueCount: due.length, priority: due[0] }
}
