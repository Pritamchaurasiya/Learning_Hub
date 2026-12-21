import { useState } from 'react'
import { gradeReview, type ReviewCard } from './review'

export default function ReviewPanel({
  cards,
  change,
}: {
  cards: ReviewCard[]
  change: (cards: ReviewCard[]) => boolean
}) {
  const [active, select] = useState<string>()
  const [choice, choose] = useState<number>()
  const [hint, showHint] = useState(false)
  const current = cards.find(c => c.id === active)
  const due = cards.filter(c => c.due <= Date.now()).sort((a, b) => a.due - b.due)
  function start(id: string) {
    select(id)
    choose(undefined)
    showHint(false)
  }
  function answer(k: number) {
    if (!current || choice !== undefined) return
    const updated = gradeReview(current, k === current.quiz.correct, Date.now())
    if (change(cards.map(c => (c.id === current.id ? updated : c)))) choose(k)
  }
  return (
    <div className="review-panel">
      <p>Cards stay in this browser. Save quizzes explicitly and remove them whenever you like.</p>
      {current ? (
        <section className="quiz">
          <h3>{current.quiz.prompt}</h3>
          {current.quiz.choices.map((c, k) => (
            <button key={k} disabled={choice !== undefined} onClick={() => answer(k)}>
              <b>{'ABCD'[k]}</b> {c}
            </button>
          ))}
          {choice === undefined ? (
            hint ? (
              <p>{current.quiz.hint}</p>
            ) : (
              <button onClick={() => showHint(true)}>Get a hint</button>
            )
          ) : (
            <>
              <p role="status">
                {choice === current.quiz.correct ? 'Correct.' : 'Review the explanation.'}{' '}
                {current.quiz.why}
              </p>
              <button onClick={() => select(undefined)}>Back to reviews</button>
            </>
          )}
        </section>
      ) : (
        <>
          <p>
            {due.length} due · {cards.length} saved
          </p>
          {due.length > 0 && (
            <button className="primary" onClick={() => start(due[0].id)}>
              Review next card
            </button>
          )}
          {cards.length === 0 && <p>Save a quiz from the tutor to begin.</p>}
          {cards
            .slice()
            .sort((a, b) => a.due - b.due)
            .map(c => (
              <div className="review-row" key={c.id}>
                <div>
                  <strong>{c.quiz.prompt}</strong>
                  <small>
                    {c.due <= Date.now() ? 'Due now' : new Date(c.due).toLocaleString()}
                  </small>
                </div>
                <button
                  aria-label={`Remove card: ${c.quiz.prompt}`}
                  onClick={() => change(cards.filter(x => x.id !== c.id))}
                >
                  Remove
                </button>
              </div>
            ))}
        </>
      )}
    </div>
  )
}
