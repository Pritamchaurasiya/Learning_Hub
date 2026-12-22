import { useRef, useState } from 'react'
import { gradeReview, type ReviewCard } from './review'
import { advanceReviewSession, startReviewSession, type ReviewSession } from './reviewSession'

export default function ReviewPanel({
  cards,
  change,
  busy,
  account,
  signedIn,
  connect,
  disconnect,
  importDevice,
}: {
  cards: ReviewCard[]
  change: (cards: ReviewCard[]) => Promise<boolean>
  busy: boolean
  account: boolean
  signedIn: boolean
  connect: () => void
  disconnect: () => void
  importDevice: () => void
}) {
  const [active, select] = useState<string>()
  const [choice, choose] = useState<number>()
  const [hint, showHint] = useState(false)
  const [session, setSession] = useState<ReviewSession>()
  const saving = useRef(false)
  const current = cards.find(c => c.id === (session ? session.ids[session.index] : active))
  const finished = !!session && session.index >= session.ids.length
  const due = cards.filter(c => c.due <= Date.now()).sort((a, b) => a.due - b.due)
  function start(id: string) {
    setSession(undefined)
    select(id)
    choose(undefined)
    showHint(false)
  }
  async function answer(k: number) {
    if (!current || choice !== undefined || saving.current) return
    saving.current = true
    const updated = gradeReview(current, k === current.quiz.correct, Date.now())
    try {
      if (await change(cards.map(c => (c.id === current.id ? updated : c)))) {
        choose(k)
        if (session)
          setSession({
            ...session,
            correct: session.correct + Number(k === current.quiz.correct),
            incorrect: session.incorrect + Number(k !== current.quiz.correct),
          })
      }
    } finally {
      saving.current = false
    }
  }
  function advance() {
    if (!session) return
    setSession(advanceReviewSession(session, cards, Date.now()))
    choose(undefined)
    showHint(false)
  }
  function exitSession() {
    setSession(undefined)
    select(undefined)
    choose(undefined)
    showHint(false)
  }
  return (
    <div className="review-panel">
      <p>
        {account
          ? 'Account queue is available on your signed-in devices.'
          : 'Cards stay in this browser. Save quizzes explicitly and remove them whenever you like.'}
      </p>
      {!session &&
        signedIn &&
        (account ? (
          <>
            <button disabled={busy} onClick={importDevice}>
              Import this browser’s cards
            </button>
            <p>
              Import adds all cards saved in this browser to your account. Existing account cards
              keep their progress.
            </p>
            <button disabled={busy} onClick={disconnect}>
              Use browser queue
            </button>
          </>
        ) : (
          <button disabled={busy} onClick={connect}>
            Use account queue
          </button>
        ))}
      {session && !finished && (
        <div className="review-session-progress">
          <p>
            Daily session · Card {session.index + 1} of {session.ids.length}
          </p>
          <progress
            aria-label="Session progress"
            max={session.ids.length}
            value={session.correct + session.incorrect + session.skipped}
          />
          <button disabled={busy} onClick={exitSession}>
            End session
          </button>
        </div>
      )}
      {finished && session ? (
        <section className="quiz">
          <h3>Session complete</h3>
          <p role="status">
            {session.correct} correct · {session.incorrect} incorrect · {session.skipped} skipped
          </p>
          <p>{due.length} cards remain due.</p>
          <button onClick={exitSession}>Back to reviews</button>
        </section>
      ) : session && !current ? (
        <section className="quiz">
          <p>This card is no longer available.</p>
          <button
            onClick={() => {
              const next = advanceReviewSession(session, cards, Date.now())
              setSession({ ...next, skipped: next.skipped + 1 })
              choose(undefined)
              showHint(false)
            }}
          >
            Continue session
          </button>
        </section>
      ) : current ? (
        <section className="quiz">
          <h3>{current.quiz.prompt}</h3>
          {current.quiz.choices.map((c, k) => (
            <button key={k} disabled={busy || choice !== undefined} onClick={() => void answer(k)}>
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
              {session ? (
                <button onClick={advance}>Continue session</button>
              ) : (
                <button onClick={exitSession}>Back to reviews</button>
              )}
            </>
          )}
        </section>
      ) : (
        <>
          <p>
            {due.length} due · {cards.length} saved
          </p>
          {due.length > 0 && (
            <>
              <button
                className="primary"
                disabled={busy}
                onClick={() => {
                  setSession(startReviewSession(cards, Date.now()))
                  select(undefined)
                  choose(undefined)
                  showHint(false)
                }}
              >
                Start daily session
              </button>
              <button disabled={busy} onClick={() => start(due[0].id)}>
                Review next card
              </button>
            </>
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
                  disabled={busy}
                  onClick={() => void change(cards.filter(x => x.id !== c.id))}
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
