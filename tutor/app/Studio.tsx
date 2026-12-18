'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAnimate } from 'framer-motion/mini'
import {
  Atom,
  Braces,
  FunctionSquare,
  Search,
  ChevronRight,
  Check,
  ArrowRight,
  Lightbulb,
  Clock3,
  Flame,
  BookOpen,
  WifiOff,
  Bookmark,
  CheckCircle2,
  ArrowLeft,
  RotateCcw,
  Layers3,
  X,
} from 'lucide-react'
import { StudyIllustration } from './StudyIllustration'
import { lessonById, lessons, notes } from '../lib/catalog'
import type { Plan, Challenge, Grade, SearchHit } from '../lib/contracts'

const levels = ['Foundation', 'Core', 'Challenge']
const icon = (subject: string) =>
  subject === 'Physics' ? Atom : subject === 'Mathematics' ? FunctionSquare : Braces
const when = (s: string) =>
  new Date(s).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
const failure = (e: unknown) => (e instanceof Error ? e.message : 'Please try again.')
async function request<T>(path: string, data?: object, signal?: AbortSignal): Promise<T> {
  let r
  try {
    r = await fetch('/api/studio/' + path, {
      method: data ? 'POST' : 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      signal: signal ?? AbortSignal.timeout(55000),
      ...(data
        ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
        : {}),
    })
  } catch {
    throw new Error('Connection interrupted. Your lesson is still available.')
  }
  const result = await r.json().catch(() => null)
  if (!r.ok || !result) throw new Error(result?.error ?? 'Practice is temporarily unavailable.')
  return result as T
}
export default function Studio({
  resources,
}: {
  resources: Record<string, { pdf?: string; video?: string; stream?: string }>
}) {
  const [id, setId] = useState(lessons[0].id)
  const lesson = lessonById.get(id)!
  const media = resources[id]
  const [playing, setPlaying] = useState('')
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [plan, setPlan] = useState<Plan>()
  const [profile, setProfile] = useState('')
  const [offline, setOffline] = useState(false)
  const [lite, setLite] = useState(false)
  const [step, setStep] = useState(0)
  const [saved, setSaved] = useState<string[]>([])
  const [problem, setProblem] = useState<Challenge>()
  const [choice, setChoice] = useState<number>()
  const [grade, setGrade] = useState<Grade>()
  const [hint, setHint] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [connectError, setConnectError] = useState('')
  const [now, setNow] = useState(0)
  const [onlySaved, setOnlySaved] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const pane = useRef<HTMLElement>(null)
  const [working, animate] = useAnimate<HTMLDivElement>()
  function moveStep(n: number) {
    setStep(n)
    if (!lite && working.current && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      animate(
        working.current,
        { transform: ['translateY(3px)', 'translateY(0)'], opacity: [0.75, 1] },
        { duration: 0.16 },
      )
    }
  }
  const init = useRef(false)
  const chosen = useRef(false)
  const connect = useCallback(async (ticket?: string) => {
    setConnectError('')
    try {
      const { profile } = await request<{ profile: string }>('session', ticket ? { ticket } : {})
      setProfile(profile)
      const fresh = await request<Plan>('plan')
      if (!chosen.current && lessonById.has(fresh.suggested)) setId(fresh.suggested)
      setPlan(fresh)
      setNow(Date.now())
    } catch (e) {
      setConnectError(failure(e))
    }
  }, [])
  useEffect(() => {
    const online = () => {
      setOffline(false)
      void connect()
    }
    const lost = () => setOffline(true)
    window.addEventListener('online', online)
    window.addEventListener('offline', lost)
    const timer = setInterval(() => setNow(Date.now()), 15000)
    if (!init.current) {
      init.current = true
      setOffline(!navigator.onLine)
      const ticket = new URLSearchParams(location.hash.slice(1)).get('ticket')
      if (ticket) history.replaceState(null, '', location.pathname)
      void connect(ticket ?? undefined)
      if ('serviceWorker' in navigator)
        void navigator.serviceWorker
          .register('/studio/sw.js', { scope: '/studio/' })
          .catch(() => undefined)
      const net = (
        navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
      ).connection
      setLite(Boolean(net?.saveData || net?.effectiveType?.includes('2g')))
      try {
        setSaved(
          lessons
            .filter((l) => localStorage.getItem('lh:bookmark:' + l.id) === '1')
            .map((l) => l.id),
        )
        if (localStorage.getItem('lh:lite') === '1') setLite(true)
      } catch {}
    }
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', lost)
    }
  }, [connect])
  useEffect(() => {
    if (lite || matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse)').matches) return
    let dispose: (() => void) | undefined
    let cancelled = false
    void import('lenis')
      .then(({ default: Lenis }) => {
        if (cancelled) return
        const lenis = new Lenis({
          autoRaf: true,
          lerp: 0.22,
          anchors: true,
          allowNestedScroll: true,
        })
        dispose = () => lenis.destroy()
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      dispose?.()
    }
  }, [lite])
  useEffect(() => {
    if (!q.trim() || offline || !profile) return
    const controller = new AbortController()
    const timer = setTimeout(
      () =>
        void request<SearchHit[]>(
          'search?q=' + encodeURIComponent(q.trim()),
          undefined,
          controller.signal,
        )
          .then((result) => {
            if (!controller.signal.aborted) setHits(result.length ? result : null)
          })
          .catch(() => undefined),
      240,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [q, offline, profile])
  const bookmark = saved.includes(id)
  const visible = (
    hits?.map((h) => lessonById.get(h.id)!).filter(Boolean) ??
    lessons.filter((l) => (l.title + ' ' + notes(l)).toLowerCase().includes(q.trim().toLowerCase()))
  ).filter((l) => !onlySaved || saved.includes(l.id))
  const card = plan?.cards.find((c) => c.lesson === id)
  const due = plan?.cards.filter((c) => Date.parse(c.dueAt) <= now) ?? []
  const future = card && Date.parse(card.dueAt) > now
  const focusPane = () =>
    requestAnimationFrame(() => {
      pane.current?.focus({ preventScroll: true })
      pane.current?.scrollIntoView({ block: 'nearest' })
    })
  function clear() {
    setPlaying('')
    setProblem(undefined)
    setChoice(undefined)
    setGrade(undefined)
    setError('')
    setHint(false)
  }
  function select(next: string) {
    if (busy) return
    chosen.current = true
    clear()
    setId(next)
    setStep(0)
    setDrawer(false)
    focusPane()
  }
  async function start() {
    if (busy || !plan) return
    chosen.current = true
    clear()
    setBusy(true)
    try {
      setProblem(await request<Challenge>('practice', { lesson: id }))
      focusPane()
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(false)
    }
  }
  async function check() {
    if (!problem || choice === undefined || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await request<Grade>('answer', { attempt: problem.attempt, choice })
      setGrade(result)
      setNow(Date.now())
      setPlan(
        (p) =>
          p && {
            ...p,
            cards: [
              ...p.cards.filter((c) => c.lesson !== id),
              {
                lesson: id,
                difficulty: result.difficulty,
                revision: (card?.revision ?? 0) + 1,
                dueAt: result.dueAt,
              },
            ],
          },
      )
      setPlan(await request<Plan>('plan'))
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(false)
    }
  }
  const next =
    plan && plan.suggested !== id
      ? plan.suggested
      : lessons.find((l) => l.id !== id && !plan?.cards.some((c) => c.lesson === l.id))?.id
  return (
    <>
      <main className="frame">
        <div className="heading">
          <div>
            <p className="eyebrow">Study room</p>
            <h1>Guided practice</h1>
          </div>
          <button
            className="textBtn"
            aria-pressed={lite}
            onClick={() => {
              setLite(!lite)
              try {
                localStorage.setItem('lh:lite', lite ? '0' : '1')
              } catch {}
            }}
          >
            <span className="toggle" />
            Low data
          </button>
        </div>
        {(offline || connectError) && (
          <div className="notice" role="status">
            <WifiOff size={18} />
            {offline ? 'Offline reading · Reconnect to check answers.' : connectError}
            <button onClick={() => void connect()}>Reconnect</button>
          </div>
        )}
        <button className="mobilePick" onClick={() => setDrawer(!drawer)} aria-expanded={drawer}>
          <Layers3 size={18} />
          Choose lesson <ChevronRight size={16} />
        </button>
        <div className="workspace">
          <aside className={'panel shelf ' + (drawer ? 'open' : '')} aria-label="Lesson library">
            <div className="flex items-center justify-between">
              <h2>Lessons</h2>
              <span className="count">{lessons.length}</span>
            </div>
            <label className="search">
              <Search size={18} />
              <input
                aria-label="Search lessons and notes"
                type="search"
                value={q}
                maxLength={120}
                placeholder="Search notes"
                onChange={(e) => {
                  setQ(e.target.value)
                  setHits(null)
                }}
              />
            </label>
            <div className="filters">
              <button aria-pressed={!onlySaved} onClick={() => setOnlySaved(false)}>
                All
              </button>
              <button aria-pressed={onlySaved} onClick={() => setOnlySaved(true)}>
                Saved ({saved.length})
              </button>
            </div>
            {visible.map((l) => {
              const Icon = icon(l.subject)
              return (
                <button
                  key={l.id}
                  disabled={busy}
                  className="lessonRow"
                  aria-current={l.id === id ? 'true' : undefined}
                  onClick={() => select(l.id)}
                >
                  <span className="tile">
                    <Icon size={19} />
                  </span>
                  <span>
                    <small>{l.subject}</small>
                    {l.title}
                  </span>
                  {l.id === id && <ChevronRight size={16} />}
                </button>
              )
            })}
            {!visible.length && (
              <p className="subtle py-4">
                {onlySaved && !saved.length
                  ? 'Bookmark a lesson to save it on this device.'
                  : 'No matching lessons.'}
              </p>
            )}
          </aside>
          <section
            className="panel lesson"
            id="lesson"
            ref={pane}
            tabIndex={-1}
            aria-label="Current lesson"
          >
            <div key={id + (problem ? 'practice' : 'lesson')}>
              <div className="cover">
                <div className="flex items-center justify-between">
                  <span className="tag">
                    <BookOpen size={15} />
                    {lesson.subject}
                  </span>
                  <button
                    aria-label="Save lesson on this device"
                    aria-pressed={bookmark}
                    className="save"
                    onClick={() => {
                      setSaved(bookmark ? saved.filter((s) => s !== id) : [...saved, id])
                      try {
                        localStorage.setItem('lh:bookmark:' + id, bookmark ? '0' : '1')
                      } catch {
                        setError('Bookmarks are available until you close this tab.')
                      }
                    }}
                  >
                    <Bookmark size={19} fill={bookmark ? 'currentColor' : 'none'} />
                  </button>
                </div>
                <h2>{lesson.title}</h2>
                <p className="formula">{lesson.formula}</p>
              </div>
              <div className="body">
                {!problem ? (
                  <>
                    <p>{lesson.concept}</p>
                    {media && !offline && (
                      <div className="flex flex-wrap gap-3 mt-3">
                        {media.pdf && (
                          <a
                            className="textBtn"
                            target="_blank"
                            rel="noopener noreferrer"
                            href={media.pdf}
                          >
                            Open PDF
                          </a>
                        )}
                        {!lite && media.stream && (
                          <button
                            className="textBtn"
                            aria-expanded={playing === id}
                            onClick={() => setPlaying(playing === id ? '' : id)}
                          >
                            {playing === id ? 'Close video' : 'Watch lesson'}
                          </button>
                        )}
                        {!lite && playing === id && media.stream && (
                          <iframe
                            className="w-full aspect-video"
                            loading="lazy"
                            title={lesson.title}
                            allowFullScreen
                            src={`https://iframe.videodelivery.net/${media.stream}`}
                          />
                        )}
                        {!lite && media.video && !media.stream && (
                          <video
                            className="w-full"
                            controls
                            playsInline
                            preload="none"
                            src={media.video}
                            aria-label={lesson.title}
                          />
                        )}
                      </div>
                    )}
                    <div className="rule" />
                    <div className="flex justify-between gap-2 items-center">
                      <h3>Worked example</h3>
                      <span className="step">Step {step + 1} of 3</span>
                    </div>
                    <p className="question">{lesson.example}</p>
                    <div ref={working} className="working" aria-live="polite">
                      <div className="bars" aria-hidden="true">
                        {lesson.steps.map((_, i) => (
                          <span key={i} className={i <= step ? 'filled' : ''} />
                        ))}
                      </div>
                      <p>{lesson.steps[step]}</p>
                      {step === 2 && <p className="mt-3 font-semibold">{lesson.takeaway}</p>}
                    </div>
                    <div className="actions">
                      {step > 0 && (
                        <button className="secondary" onClick={() => moveStep(step - 1)}>
                          <ArrowLeft size={16} /> Back
                        </button>
                      )}
                      {step < 2 && (
                        <button
                          className="primary"

                          onClick={() => moveStep(step + 1)}
                        >
                          Next step <ArrowRight size={17} />
                        </button>
                      )}
                      {!future && (
                        <button
                          className={step === 2 ? 'primary' : 'secondary'}
                          disabled={busy || offline || !plan}
                          onClick={() => void start()}
                        >
                          {busy
                            ? 'Opening…'
                            : !plan && !connectError
                              ? 'Connecting…'
                              : 'Try a question'}{' '}
                          <ChevronRight size={17} />
                        </button>
                      )}
                    </div>
                    {future && (
                      <p className="notice">
                        <Clock3 size={18} />
                        Next review on {when(card.dueAt)}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <h3>Check your understanding</h3>
                      <span className="step">{levels[problem.difficulty]}</span>
                    </div>
                    <fieldset disabled={busy || !!grade}>
                      <legend className="question">{problem.prompt}</legend>
                      {problem.choices.map((c, i) => (
                        <label key={c} className="choice">
                          <input
                            type="radio"
                            name="choice"
                            checked={choice === i}
                            onChange={() => setChoice(i)}
                          />
                          {c}
                          {grade?.answer === c && <Check size={18} />}
                        </label>
                      ))}
                    </fieldset>
                    {grade ? (
                      <>
                        <div className="feedback" role="status">
                          <b>
                            {grade.correct ? 'Correct!' : 'Let’s review'} · {grade.answer}
                          </b>
                          <p>{grade.solution}</p>
                          <p className="mt-2 text-sm">Next review · {when(grade.dueAt)}</p>
                        </div>
                        <div className="actions">
                          {next && (
                            <button
                              className="primary"
                              onClick={() => select(next)}
                              disabled={busy}
                            >
                              Next lesson <ArrowRight size={16} />
                            </button>
                          )}
                          <button className="secondary" onClick={clear}>
                            Read again
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        {hint && (
                          <p className="working" role="status">
                            {problem.hint}
                          </p>
                        )}
                        <div className="actions">
                          <button
                            className="primary"
                            disabled={choice === undefined || busy || offline}
                            onClick={() => void check()}
                          >
                            {busy ? 'Checking…' : 'Check answer'}
                          </button>
                          <button
                            className="secondary"
                            aria-expanded={hint}
                            onClick={() => setHint(!hint)}
                          >
                            <Lightbulb size={17} />
                            {hint ? 'Hide hint' : 'Get a hint'}
                          </button>
                          <button className="textBtn" onClick={clear} disabled={busy}>
                            Back to lesson
                          </button>
                        </div>
                      </>
                    )}
                  </>
                )}
                {error && (
                  <p role="alert" className="notice">
                    {error}
                    <button
                      onClick={() => {
                        clear()
                        void connect()
                      }}
                    >
                      Refresh
                    </button>
                  </p>
                )}
              </div>
            </div>
          </section>
          <aside className="side">
            <div className="panel stats">
              <h2>Your progress</h2>
              {plan ? (
                <>
                  <div className="statsRow">
                    <div>
                      <Flame size={21} />
                      <strong>{plan.streak}</strong>
                      <small>Day streak</small>
                    </div>
                    <div>
                      <CheckCircle2 size={20} />
                      <strong>
                        {plan.correct}/{plan.answered}
                      </strong>
                      <small>Correct</small>
                    </div>
                  </div>
                  <p className="subtle">
                    {profile === 'account' ? 'Linked to LearningHub' : 'Linked to this browser'}
                  </p>
                  {profile === 'account' && (
                    <button
                      className="textBtn"
                      onClick={async () => {
                        try {
                          await request('session/end', {})
                          location.reload()
                        } catch (e) {
                          setError(failure(e))
                        }
                      }}
                    >
                      <X size={15} /> End session
                    </button>
                  )}
                </>
              ) : (
                <p className="subtle py-4" role="status">
                  {connectError ? 'Progress unavailable' : 'Loading your plan…'}
                </p>
              )}
            </div>
            <div className="panel reviews">
              <div className="flex items-center gap-2">
                <RotateCcw size={18} />
                <h2>Review queue</h2>
              </div>
              {!lite && (!plan || !plan.cards.length) && <StudyIllustration />}
              {!plan?.cards.length ? (
                <p className="subtle">Check your first answer to schedule a review.</p>
              ) : (
                <>
                  <p className="subtle mt-3">
                    {due.length ? due.length + ' due now' : 'All caught up for now'}
                  </p>
                  {plan.cards.map((c) => (
                    <button key={c.lesson} disabled={busy} onClick={() => select(c.lesson)}>
                      {lessonById.get(c.lesson)?.title}
                      <small>{Date.parse(c.dueAt) <= now ? 'Review now' : when(c.dueAt)}</small>
                    </button>
                  ))}
                </>
              )}
            </div>
          </aside>
        </div>
      </main>
    </>
  )
}
