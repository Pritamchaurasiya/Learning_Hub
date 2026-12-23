import { useEffect, useState } from 'react'
import type { ReviewCard } from './review'
import { reviewPlan } from './reviewPlanner'

export default function ReviewSchedule({ cards }: { cards: ReviewCard[] }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const plan = reviewPlan(cards, now)
  const max = Math.max(1, ...plan.days.map(d => d.count))
  const format = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
  return (
    <section className="review-planner" aria-label="7-day review planner">
      <h3>7-day review planner</h3>
      <p>
        {plan.dueNow} due now · {plan.overdue} before today
      </p>
      {plan.sessions > 0 && (
        <p>
          About {plan.sessions} daily {plan.sessions === 1 ? 'session' : 'sessions'} to clear the
          current queue.
        </p>
      )}
      {plan.next !== undefined && (
        <p>Next scheduled review · {new Date(plan.next).toLocaleString()}</p>
      )}
      <details>
        <summary>View scheduled workload</summary>
        <ul>
          {plan.days.map((day, i) => (
            <li key={day.start}>
              <span>{i === 0 ? 'Today' : format.format(day.start)}</span>
              <span className="review-plan-bar" aria-hidden="true">
                <span style={{ width: `${(day.count / max) * 100}%` }} />
              </span>
              <strong>{day.count}</strong>
            </li>
          ))}
        </ul>
        <small>
          Counts use your local dates and currently scheduled cards. Older overdue cards are listed
          separately. Reviews can change the schedule.
        </small>
      </details>
    </section>
  )
}
