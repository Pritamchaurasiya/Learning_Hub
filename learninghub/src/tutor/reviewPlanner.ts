import type { ReviewCard } from './review'

export function reviewPlan(cards: ReviewCard[], now: number) {
  const date = new Date(now)
  const boundaries = Array.from({ length: 8 }, (_, i) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + i).getTime()
  )
  const days = boundaries.slice(0, 7).map((start, i) => ({
    start,
    count: cards.filter(c => c.due >= start && c.due < boundaries[i + 1]).length,
  }))
  const overdue = cards.filter(c => c.due < boundaries[0]).length
  const dueNow = cards.filter(c => c.due <= now).length
  const next = cards.reduce<number | undefined>(
    (earliest, c) =>
      c.due > now && (earliest === undefined || c.due < earliest) ? c.due : earliest,
    undefined
  )
  return { days, overdue, dueNow, next, sessions: Math.ceil(dueNow / 10) }
}
