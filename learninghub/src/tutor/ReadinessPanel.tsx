import { useEffect, useState } from 'react'
import type { ReviewCard } from './review'
import { reviewReadiness } from './reviewReadiness'

export default function ReadinessPanel({
  cards,
  onReview,
  disabled,
  canStart,
}: {
  cards: ReviewCard[]
  onReview: (id: string) => void
  disabled: boolean
  canStart: boolean
}) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const { stages, dueCount, priority } = reviewReadiness(cards, now)
  return (
    <section className="review-readiness" aria-label="Review readiness">
      <h3>Review readiness</h3>
      <p>Cards by scheduling stage</p>
      <ul>
        <li>
          First or retry <strong>{stages.first}</strong>
        </li>
        <li>
          Building interval <strong>{stages.building}</strong>
        </li>
        <li>
          Longer interval <strong>{stages.longer}</strong>
        </li>
      </ul>
      <small>Stages describe the current schedule. They do not measure mastery.</small>
      {priority && (
        <div className="review-priority">
          <p>
            {dueCount} {dueCount === 1 ? 'card is' : 'cards are'} due for review.
          </p>
          <p>
            <strong>Suggested next card</strong> · {priority.quiz.prompt}
          </p>
          {canStart && (
            <button disabled={disabled} onClick={() => onReview(priority.id)}>
              Review suggested card
            </button>
          )}
        </div>
      )}
    </section>
  )
}
