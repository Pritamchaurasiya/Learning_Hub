import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowUp,
  ArrowUpRight,
  Atom,
  BookOpen,
  Braces,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  SlidersHorizontal,
  FileText,
  GraduationCap,
  History,
  Languages,
  Lightbulb,
  Loader2,
  Menu,
  MessageCircle,
  Mic,
  Paperclip,
  Plus,
  LineChart,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
  WifiOff,
  Brain,
  Compass,
  BookMarked,
  Sigma,
} from 'lucide-react'
import { useStore } from '../stores/useStore'
import { useSpeechVoice } from '../hooks/useSpeechVoice'
import { fetchApi } from '../utils/api'
import { SEO } from '../components/SEO'
import { TutorMark } from './TutorMark'
import { useTutorLanguage } from '../hooks/useTutorLanguage'
import { checkAlgebra } from './algebra'

import { clearCheckpoint } from './reviewSession'
import {
  addReview,
  importReviews,
  loadReviews,
  reviewSnapshot,
  saveReviews,
  type ReviewCard,
  type ReviewSnapshot,
} from './review'
import {
  ask,
  comparison,
  coachLabel,
  type TutorOptions,
  excerpts,
  languages,
  levels,
  localTurn,
  matchLesson,
  modes,
  noteFile,
  nextQuizPrompt,
  nextLocalLevel,
  answerQuiz,
  firstTryCorrect,
  respond,
  topics,
  type Level,
  type Mode,
  type Paper,
  type Thread,
  type Turn,
} from './study'
import type { PracticeLevel } from './practiceVariants'
import { ToolSettings, ResearchResults } from './ResearchTools'
import { providers, type Discovery } from '../../../tutor/lib/discovery'
import OfflineTools from './OfflineTools'
import './tutor.css'

const Reply = lazy(() => import('./Reply'))
const GraphLab = lazy(() => import('./GraphLab'))
const ReviewPanel = lazy(() => import('./ReviewPanel'))
function Inline({ text }: { text: string }) {
  if (!text.includes('$') && !text.includes('\\(')) return <>{text}</>
  return (
    <Suspense fallback={text}>
      <Reply text={text} inline />
    </Suspense>
  )
}
const modeIcons = [Sparkles, Lightbulb, Brain, Search]
const suggestions = [
  {
    icon: Atom,
    tag: 'Physics',
    question: 'How do velocity graphs show displacement?',
    short: 'Velocity graphs',
    topic: 'velocity time graphs physics education',
  },
  {
    icon: Sigma,
    tag: 'Maths',
    question: 'How does the chain rule work?',
    short: 'The chain rule',
    topic: 'teaching derivatives chain rule',
  },
  {
    icon: Braces,
    tag: 'Computer science',
    question: 'Why is merge sort O(n log n)?',
    short: 'Merge sort',
    topic: 'merge sort algorithms',
  },
]
const prompts: Record<Mode, string> = {
  Explain: 'Ask your tutor about any topic…',
  Guide: 'Share your step or try 2x + 5 = 13 → 2x = 8…',
  Quiz: 'What should we practise?',
  Research: 'Search for a research topic, e.g. spaced repetition…',
}
function newThread(): Thread {
  return { id: crypto.randomUUID(), turns: [] }
}
const uniqueTitle = (t: Thread) => t.turns[0]?.q.slice(0, 65) || 'New session'
type Panel =
  'offline' | 'tools' | 'notes' | 'graph' | 'history' | 'lessons' | 'privacy' | 'menu' | 'review'
const title: Record<Panel, string> = {
  tools: 'Tutor settings',
  offline: 'Study offline',
  notes: 'Study notes',
  graph: 'Graph lab',
  history: 'Your sessions',
  lessons: 'Local lessons',
  privacy: 'About this tutor',
  menu: 'LearningHub',
  review: 'Review queue',
}
const link = (p: Paper) => `https://doi.org/${p.doi.split('/').map(encodeURIComponent).join('/')}`

export default function TutorPage() {
  const auth = useStore(s => s.auth)
  const loc = useLocation()
  const seed = (loc.state as { initialPrompt?: unknown } | null)?.initialPrompt
  const [input, setInput] = useState(typeof seed === 'string' ? seed.slice(0, 2000) : '')
  const inputRef = useRef(input)
  inputRef.current = input
  const [thread, setThread] = useState<Thread>(newThread)
  const [reviews, setReviews] = useState<ReviewCard[]>(() => {
    try {
      return loadReviews()
    } catch {
      return []
    }
  })
  const [reviewNotice, setReviewNotice] = useState('')
  const [accountQueue, setAccountQueue] = useState<ReviewSnapshot>()
  const [reviewBusy, setReviewBusy] = useState(false)
  const reviewLock = useRef(false)
  const accountEpoch = useRef(0)
  const previousReviewOwner = useRef(auth.isAuthenticated ? auth.user?.id : undefined)
  const visibleReviews = accountQueue?.cards ?? reviews
  const [past, store] = useState<Thread[]>([])
  const [mode, chooseMode] = useState<Mode>('Explain')
  const [level, chooseLevel] = useState<Level>('Exam prep')
  const [language, setLang] = useTutorLanguage(auth.user?.id)
  const otherDraft = useRef('')
  const [retryQuestion, setRetryQuestion] = useState('')
  const [cloud, toggle] = useState(new URLSearchParams(loc.search).get('local') !== '1')
  const [options, configure] = useState<TutorOptions>({
    deep: false,
    quickModel: 'gemma',
    tools: ['papers', 'wiki', 'github'],
    autoBrief: true,
    autoQuiz: false,
  })
  const [phase, setPhase] = useState('')
  const [activeTurn, setActiveTurn] = useState<number>()
  const [online, connected] = useState(navigator.onLine)
  const [panel, open] = useState<Panel>()
  const [note, attach] = useState('')
  const [draft, edit] = useState('')
  const [notice, warn] = useState('')
  const [problem, fail] = useState('')
  const [retryPapers, rememberPapers] = useState<Paper[]>()
  const [pending, show] = useState('')
  const [loading, launching] = useState(false)
  const [copied, copy] = useState(-1)
  const ctrl = useRef<AbortController | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const live = cloud && online
  const busy = !!pending || loading
  const policy = (
    document as Document & {
      featurePolicy?: { allowsFeature(name: string): boolean }
    }
  ).featurePolicy
  const turns = thread.turns
  const scores = turns.filter(t => t.quiz && t.choice !== undefined)
  const limit = mode === 'Research' ? 120 : 2000
  const { speak, stopSpeaking, speakingMessageId, isListening, toggleListening, isSupported } =
    useSpeechVoice({
      onTranscript: s => setInput(v => `${v} ${s}`.trim()),
      onError: () => fail('Voice is unavailable. You can type your question instead.'),
    })
  useEffect(() => {
    const owner = auth.isAuthenticated ? auth.user?.id : undefined
    if (previousReviewOwner.current && previousReviewOwner.current !== owner)
      clearCheckpoint(previousReviewOwner.current)
    previousReviewOwner.current = owner
    accountEpoch.current++
    setAccountQueue(undefined)
    setReviewNotice('')
    return () => {
      accountEpoch.current++
    }
  }, [auth.isAuthenticated, auth.user?.id])
  useEffect(() => {
    const sync = () => {
      try {
        setReviews(loadReviews())
      } catch {
        setReviewNotice('Saved reviews are unavailable in this browser.')
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  useEffect(() => {
    const change = () => connected(navigator.onLine)
    window.addEventListener('online', change)
    window.addEventListener('offline', change)
    return () => {
      window.removeEventListener('online', change)
      window.removeEventListener('offline', change)
      ctrl.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (panel) {
      if (!modal.current?.open) modal.current?.showModal()
    } else modal.current?.close()
  }, [panel])
  useEffect(() => {
    const box = scroll.current
    if (!box) return
    const latest = box.querySelector('article:last-of-type')
    if (activeTurn !== undefined) {
      box.querySelector('[data-generating]')?.scrollIntoView({ block: 'start' })
    } else if (!pending && latest)
      box.scrollTop += latest.getBoundingClientRect().top - box.getBoundingClientRect().top - 14
    else box.scrollTop = box.scrollHeight
  }, [activeTurn, pending, thread.id, turns.length])
  function setPanel(p: Panel) {
    warn('')
    if (p === 'notes') edit(note)
    open(p)
  }
  async function readAccountQueue(epoch: number) {
    const result = await fetchApi<{ data: unknown }>('/ai/tutor/review-queue', {
      bypassCache: true,
    })
    const snapshot = reviewSnapshot.parse(result.data)
    if (epoch !== accountEpoch.current || snapshot.owner !== auth.user?.id)
      throw new Error('Account changed. Reconnect your queue.')
    return snapshot
  }
  async function connectQueue() {
    if (reviewLock.current || !auth.isAuthenticated) return
    reviewLock.current = true
    setReviewBusy(true)
    const epoch = accountEpoch.current
    try {
      const snapshot = await readAccountQueue(epoch)
      setAccountQueue(snapshot)
      setReviewNotice('Account queue connected. Import browser cards separately if desired.')
    } catch {
      if (epoch === accountEpoch.current)
        setReviewNotice('Could not connect your account queue. Please retry.')
    } finally {
      reviewLock.current = false
      setReviewBusy(false)
    }
  }
  async function changeReviews(next: ReviewCard[]) {
    if (reviewLock.current) return false
    if (accountQueue) {
      reviewLock.current = true
      setReviewBusy(true)
      const epoch = accountEpoch.current
      try {
        const result = await fetchApi<{ data: unknown }>('/ai/tutor/review-queue', {
          method: 'PUT',
          body: JSON.stringify({
            owner: accountQueue.owner,
            revision: accountQueue.revision,
            cards: next,
          }),
        })
        const snapshot = reviewSnapshot.parse(result.data)
        if (epoch !== accountEpoch.current || snapshot.owner !== auth.user?.id) return false
        setAccountQueue(snapshot)
        setReviewNotice('Account queue saved.')
        return true
      } catch {
        if (epoch !== accountEpoch.current) return false
        try {
          const latest = await readAccountQueue(epoch)
          setAccountQueue(latest)
          setReviewNotice('Queue reloaded after a save error. Check it before trying again.')
        } catch {
          setReviewNotice('Could not verify the save. Reconnect before trying again.')
          setAccountQueue(undefined)
        }
        return false
      } finally {
        reviewLock.current = false
        setReviewBusy(false)
      }
    }
    try {
      loadReviews()
      saveReviews(next)
      setReviews(next)
      setReviewNotice('Review queue updated on this device.')
      return true
    } catch {
      setReviewNotice('Could not save reviews. Check browser storage settings.')
      return false
    }
  }
  async function saveQuiz(t: Turn) {
    try {
      const existing = accountQueue?.cards ?? loadReviews()
      const next = addReview(existing, t, Date.now(), crypto.randomUUID())
      if (next === existing) {
        if (!accountQueue) setReviews(existing)
        setReviewNotice('This quiz is already in your review queue.')
      } else await changeReviews(next)
    } catch (e) {
      setReviewNotice(
        e instanceof Error && e.message.includes('limit')
          ? e.message
          : 'Could not save this quiz to browser storage.'
      )
    }
  }
  async function importDevice() {
    if (!accountQueue || reviewLock.current) return
    try {
      const merged = importReviews(accountQueue.cards, loadReviews())
      await changeReviews(merged)
    } catch (e) {
      setReviewNotice(e instanceof Error ? e.message : 'Could not read browser cards.')
    }
  }
  function changeMode(m: Mode) {
    chooseMode(m)
    fail('')
    setRetryQuestion('')
    if ((m === 'Research') !== (mode === 'Research')) {
      setInput(otherDraft.current)
      otherDraft.current = input
    }
    area.current?.focus()
  }
  function switchChat(next: Thread) {
    if (busy) return
    if (next.id !== thread.id) {
      store(list =>
        [...(turns.length ? [thread] : []), ...list.filter(t => t.id !== next.id)].slice(0, 20)
      )
      otherDraft.current = ''
      setRetryQuestion('')
      setThread(next)
      setInput('')
      attach('')
      edit('')
      fail('')
      chooseMode('Explain')
      rememberPapers(undefined)
      stopSpeaking()
    }
    open(undefined)
  }
  function update(index: number, delta: Partial<Turn>) {
    setThread(old => ({
      ...old,
      turns: old.turns.map((t, k) => (k === index ? { ...t, ...delta } : t)),
    }))
  }
  async function practice() {
    if (!auth.isAuthenticated) {
      window.location.assign('/studio/')
      return
    }
    launching(true)
    try {
      const { data } = await fetchApi<{ data: { ticket: string } }>('/ai/tutor/launch', {
        method: 'POST',
        body: '{}',
      })
      window.location.assign(`/studio/#ticket=${encodeURIComponent(data.ticket)}`)
    } catch {
      open(undefined)
      fail('Could not connect your account to practice. Please retry.')
    } finally {
      launching(false)
    }
  }
  async function readFile(file?: File) {
    if (!file) return
    if (file.size > 150000 || !/\.(txt|md)$/i.test(file.name)) {
      warn('Choose a .txt or .md file under 150 KB.')
      return
    }
    try {
      const parsed = noteFile.safeParse(await file.text())
      if (!parsed.success) {
        warn('Use 1–50,000 characters of notes.')
        return
      }
      edit(parsed.data)
      warn('')
    } catch {
      warn('This file could not be read. Paste the text below.')
    }
  }
  async function send(
    raw = input,
    m = mode,
    items?: Paper[],
    forceLocal = false,
    localLevel: PracticeLevel = 2,
    resume?: { index: number; found: Discovery }
  ) {
    if (ctrl.current || loading) return
    rememberPapers(undefined)
    setRetryQuestion('')
    const checked = ask.safeParse(raw)
    if (
      !checked.success ||
      (m === 'Research' && !items && (raw.trim().length > 120 || raw.trim().length < 3))
    ) {
      fail(
        m === 'Research'
          ? 'Enter a public topic of 3–120 characters.'
          : 'Ask a question up to 2,000 characters.'
      )
      return
    }
    const q = checked.data
    const fromLibrary = forceLocal || !live
    if (m === 'Research' && (fromLibrary || !online)) {
      fail('Research needs a connection. Switch to Live AI or use local lessons.')
      return
    }
    const lesson =
      matchLesson(q) ?? (q.split(/\s+/).length < 6 ? turns[turns.length - 1]?.lesson : undefined)
    const source = items ? comparison(items) : m === 'Research' ? '' : note ? excerpts(note, q) : ''
    const ac = new AbortController()
    ctrl.current = ac
    const budget =
      m === 'Research' ? 85000 + (options.autoQuiz ? 60000 : 0) + (options.plan ? 60000 : 0) : 73000
    const timer = window.setTimeout(() => ac.abort('timeout'), budget)
    setPhase(m === 'Research' ? 'Connecting to research tools…' : 'Working through your question…')
    stopSpeaking()
    fail('')
    show(q)
    const slot = resume?.index ?? turns.length
    let published = false
    // Each phase owns the same slot. Stopping keeps earlier, validated results.
    const commitTurn = (reply: Turn) => {
      if (ac.signal.aborted) return
      setThread(old => ({
        ...old,
        turns: [...old.turns.slice(0, slot), reply, ...old.turns.slice(slot + 1)],
      }))
      if (!published && !items && !resume && raw === inputRef.current) setInput('')
      published = true
    }
    if (resume) setActiveTurn(slot)
    try {
      const checkedStep =
        m === 'Guide' && !note && !forceLocal
          ? checkAlgebra(q, language, turns[turns.length - 1]?.equation)
          : undefined
      const reply =
        checkedStep ??
        (fromLibrary
          ? localTurn(q, m, lesson, forceLocal ? '' : note, localLevel)
          : await respond(q, m, turns, language, level, source, ac.signal, items, {
              ...options,
              saved: resume?.found,
              autoBrief: !!resume || options.autoBrief,
              progress: setPhase,
              publish: result => {
                if (ac.signal.aborted) return
                commitTurn(result)
                setActiveTurn(slot)
              },
            }))
      commitTurn(reply)
    } catch (e) {
      if (!ac.signal.aborted || ac.signal.reason === 'timeout') {
        if (items) rememberPapers(items)
        if (!published && !items && !resume && raw === inputRef.current) {
          setInput(q)
          setRetryQuestion(q)
        }
        const reason = ac.signal.aborted
          ? 'The request timed out.'
          : e instanceof Error && e.name === 'Error'
            ? e.message
            : 'Could not load an answer.'
        if (lesson && !note && m !== 'Research') {
          setThread(old => ({ ...old, turns: [...old.turns, localTurn(q, m, lesson, '')] }))
          if (raw === inputRef.current) setInput('')
          fail(`${reason} Showing the matching local lesson.`)
        } else if (published) fail(`${reason} Your sources are still available.`)
        else if (items) fail(`${reason} Your paper links are still available.`)
        else fail(`${reason} You can retry or open local lessons.`)
      }
    } finally {
      clearTimeout(timer)
      ctrl.current = null
      setActiveTurn(undefined)
      show('')
    }
  }
  function pickTopic(name: string) {
    open(undefined)
    if (mode === 'Research') changeMode('Explain')
    attach('')
    void send(name, mode === 'Research' ? 'Explain' : mode, undefined, true)
  }
  const sessionList = (
    <>
      {[thread, ...past]
        .filter(t => t.turns.length)
        .map(t => (
          <div className={`thread-row ${t.id === thread.id ? 'active' : ''}`} key={t.id}>
            <button disabled={busy} onClick={() => switchChat(t)}>
              <MessageCircle />
              <span>{uniqueTitle(t)}</span>
            </button>
            <button
              disabled={busy}
              aria-label={`Remove ${uniqueTitle(t)}`}
              onClick={() => {
                if (t.id === thread.id) {
                  setThread(newThread())
                  otherDraft.current = ''
                  setRetryQuestion('')
                  attach('')
                  setInput('')
                  fail('')
                  stopSpeaking()
                } else store(list => list.filter(x => x.id !== t.id))
              }}
            >
              <Trash2 />
            </button>
          </div>
        ))}
    </>
  )
  const nav = (
    <>
      <Link className="lh-logo" to={auth.isAuthenticated ? '/dashboard' : '/'}>
        <span>
          <GraduationCap />
        </span>{' '}
        LearningHub
      </Link>
      <button
        className="new-chat"
        disabled={busy}
        onClick={() => {
          if (!thread.turns.length) {
            setInput('')
            attach('')
            fail('')
            chooseMode('Explain')
          }
          switchChat(newThread())
        }}
      >
        <Plus />
        New session
      </button>
      <div className="tool-list">
        <button onClick={() => setPanel('tools')} disabled={busy}>
          <SlidersHorizontal />
          Tutor settings
        </button>
        <button onClick={() => setPanel('offline')}>
          <Download />
          Study offline
        </button>
        <button onClick={() => setPanel('notes')}>
          <FileText />
          Study notes {note && <Check />}
        </button>
        <button onClick={() => setPanel('graph')}>
          <LineChart />
          Graph lab
        </button>
        <button onClick={() => setPanel('lessons')}>
          <BookMarked />
          Local lessons
        </button>
        <button onClick={() => setPanel('review')}>
          <History />
          Review queue
          <small className="push">
            {visibleReviews.filter(c => c.due <= Date.now()).length} due
          </small>
        </button>
        <button disabled={busy} onClick={() => void practice()}>
          <BookOpen />
          Guided practice
          <ArrowUpRight className="push" />
        </button>
        {auth.isAuthenticated && (
          <Link to="/ai-tutor/chats">
            <History />
            Saved chats
          </Link>
        )}
      </div>
      <div className="recent">
        <button onClick={() => setPanel('history')}>
          Recent sessions
          <ChevronRight />
        </button>
        {sessionList}
        {!turns.length && !past.length && (
          <p>Your sessions will appear here until you leave this page.</p>
        )}
      </div>
      <div className="tutor-account">
        <Link to={auth.isAuthenticated ? '/dashboard' : '/auth'}>
          <span>
            <GraduationCap />
          </span>
          <div>
            {auth.isAuthenticated ? 'Dashboard' : 'Sign in'}
            <small>{auth.isAuthenticated ? 'Back to LearningHub' : 'Access saved chats'}</small>
          </div>
          <ChevronRight />
        </Link>
      </div>
    </>
  )
  return (
    <div className="lh-coach" data-sentry-block="">
      <SEO title="AI Tutor · LearningHub" />
      <aside aria-label="Study tools">{nav}</aside>
      <div className="coach-body">
        <header>
          <button
            className="mobile-tools"
            aria-label="Open study tools"
            onClick={() => setPanel('menu')}
          >
            <Menu />
          </button>
          <h1>AI Tutor</h1>
          <button
            className="live-status"
            aria-pressed={live}
            onClick={() => {
              toggle(!cloud)
              fail('')
            }}
            disabled={busy || !online}
          >
            {!online ? <WifiOff /> : <i />}
            {live ? 'Live AI' : 'Local'}
          </button>
          <div className="header-prefs">
            <label>
              <Languages />
              <select
                aria-label="Reply language"
                disabled={busy}
                value={language}
                onChange={e => setLang(languages[e.target.selectedIndex])}
              >
                {languages.map(l => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              <ChevronDown />
            </label>
            <label className="level">
              <GraduationCap />
              <select
                aria-label="Study level"
                value={level}
                onChange={e => chooseLevel(levels[e.target.selectedIndex])}
              >
                {levels.map(l => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              <ChevronDown />
            </label>
            <button
              aria-label={turns.length ? 'Export session' : 'Download lessons'}
              title="Study offline"
              onClick={() => setPanel('offline')}
            >
              <Download />
            </button>
          </div>
        </header>
        <main className={turns.length || pending ? 'conversation' : 'welcome'}>
          <div className="read-pane" ref={scroll}>
            {!turns.length && !pending ? (
              <div className="intro">
                <TutorMark />
                <h2>
                  What are we <em>learning</em> today?
                </h2>
                <p>
                  {mode === 'Research'
                    ? 'Find papers, explore projects and compare what the sources say.'
                    : 'Bring a doubt, try a question or explore the research.'}
                </p>
              </div>
            ) : (
              <div className="stream" aria-live="polite">
                {turns.map((t, i) => (
                  <article key={i} data-generating={activeTurn === i ? true : undefined}>
                    <div className="question">{t.q}</div>
                    <div className="by">
                      <span>
                        <Sparkles />
                      </span>
                      {t.source}
                      <small>{t.mode}</small>
                    </div>
                    {activeTurn === i && (
                      <div role="status" className="by">
                        <Loader2 className="spin" />
                        {phase}
                      </div>
                    )}
                    {t.text && (
                      <Suspense fallback={<p>{t.text}</p>}>
                        <Reply text={t.text} />
                      </Suspense>
                    )}
                    {t.lesson && (
                      <section className="worked">
                        <h3>{t.lesson.formula}</h3>
                        <p>{t.lesson.example}</p>
                        <ol>
                          {t.lesson.steps.slice(0, t.revealed).map(step => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                        {t.revealed === t.lesson.steps.length ? (
                          <>
                            <p>{t.lesson.takeaway}</p>
                            <button
                              disabled={busy}
                              onClick={() => void send(t.lesson!.title, 'Quiz', undefined, true)}
                            >
                              Check my understanding <ArrowUpRight />
                            </button>
                          </>
                        ) : (
                          <button onClick={() => update(i, { revealed: (t.revealed || 0) + 1 })}>
                            Reveal next step <ChevronRight />
                          </button>
                        )}
                      </section>
                    )}
                    {t.excerpt && (
                      <details>
                        <summary>
                          {t.mode === 'Research' ? 'Abstract excerpts used' : 'Note passages used'}
                        </summary>
                        <p className="passage">{t.excerpt}</p>
                      </details>
                    )}
                    {t.discovery && (
                      <ResearchResults
                        turn={{ ...t, discovery: t.discovery }}
                        disabled={busy || !live}
                        onBrief={() => {
                          if (t.discovery)
                            void send(t.q, 'Research', undefined, false, 2, {
                              index: i,
                              found: t.discovery,
                            })
                        }}
                      />
                    )}
                    {t.research && t.citations && (
                      <section className="papers research-result" aria-label="Research comparison">
                        <h3>Evidence by source</h3>
                        {t.research.studies.map(study => {
                          const paper = t.citations?.[study.source - 1]
                          if (!paper) return null
                          return (
                            <div key={study.source}>
                              <a href={link(paper)} target="_blank" rel="noopener noreferrer">
                                [{study.source}] {paper.title} <ArrowUpRight />
                              </a>
                              <p>
                                <strong>Reported finding</strong> <Inline text={study.finding} />
                              </p>
                              <p>
                                <strong>Limitation</strong> <Inline text={study.limitation} />
                              </p>
                            </div>
                          )
                        })}
                        <p>
                          <strong>Comparison</strong> <Inline text={t.research.synthesis} />
                        </p>
                        <p>
                          <strong>Uncertainty</strong> <Inline text={t.research.uncertainty} />
                        </p>
                        <small>
                          Based on partial abstracts. Check the full articles before citing.
                        </small>
                      </section>
                    )}
                    {!!t.papers?.length && (
                      <section className="papers">
                        {t.papers.map((p, k) => (
                          <div key={p.doi}>
                            <small>
                              [{k + 1}] {[p.author, p.year, p.journal].filter(Boolean).join(' · ')}
                            </small>
                            <a href={link(p)} target="_blank" rel="noopener noreferrer">
                              {p.title} <ArrowUpRight />
                            </a>
                            <details>
                              <summary>Abstract excerpt</summary>
                              <p>{p.excerpt}…</p>
                            </details>
                          </div>
                        ))}
                        <button
                          disabled={busy || !live}
                          onClick={() =>
                            void send(
                              'Compare the findings and limits of these abstracts.',
                              'Research',
                              t.papers
                            )
                          }
                        >
                          Compare abstracts <Sparkles />
                        </button>
                      </section>
                    )}
                    {t.quiz && (
                      <section className="quiz">
                        <h3>
                          <Inline text={t.quiz.prompt} />
                        </h3>
                        {t.quiz.choices.map((c, k) => (
                          <button
                            key={c}
                            disabled={t.choice !== undefined || t.attempts?.includes(k)}
                            className={
                              t.choice === undefined
                                ? t.attempts?.includes(k)
                                  ? 'wrong'
                                  : ''
                                : t.quiz?.correct === k
                                  ? 'right'
                                  : t.choice === k
                                    ? 'wrong'
                                    : ''
                            }
                            onClick={() => update(i, answerQuiz(t, k))}
                          >
                            <b>{'ABCD'[k]}</b>
                            <span>
                              <Inline text={c} />
                            </span>
                            {t.choice !== undefined && t.quiz?.correct === k && (
                              <Check className="push" />
                            )}
                          </button>
                        ))}
                        {t.choice !== undefined ? (
                          <p role="status">
                            <strong>
                              {t.choice === t.quiz.correct
                                ? 'Correct.'
                                : `Review choice ${'ABCD'[t.quiz.correct]}.`}
                            </strong>{' '}
                            <Inline text={t.quiz.why} />
                          </p>
                        ) : t.hint ? (
                          <p role="status">
                            {t.attempts?.length ? 'Try again. ' : ''}
                            <Inline text={t.quiz.hint} />
                          </p>
                        ) : (
                          <button onClick={() => update(i, { hint: true })}>
                            <Lightbulb />
                            Get a hint
                          </button>
                        )}
                        {t.choice !== undefined && t.source === 'Local lesson' && (
                          <button
                            disabled={busy}
                            onClick={() => void send(t.q, 'Guide', undefined, true)}
                          >
                            Review step by step <ArrowUpRight />
                          </button>
                        )}
                        {t.choice !== undefined && t.quizTopic && nextLocalLevel(t) && (
                          <button
                            disabled={busy}
                            onClick={() => {
                              const topic = topics.find(item => item.id === t.quizTopic)
                              const next = nextLocalLevel(t)
                              if (topic && next)
                                void send(topic.title, 'Quiz', undefined, true, next)
                            }}
                          >
                            {firstTryCorrect(t)
                              ? 'Try a harder question'
                              : 'Try a simpler question'}
                            <ArrowUpRight />
                          </button>
                        )}
                        {t.choice !== undefined && (
                          <button disabled={reviewBusy} onClick={() => void saveQuiz(t)}>
                            <BookMarked /> Save for review
                          </button>
                        )}
                        {t.choice !== undefined && t.source === coachLabel && live && (
                          <button
                            disabled={busy}
                            onClick={() => {
                              changeMode('Quiz')
                              setInput(nextQuizPrompt(t))
                            }}
                          >
                            {firstTryCorrect(t)
                              ? 'Try a harder question'
                              : 'Practise a simpler example'}
                            <ArrowUpRight />
                          </button>
                        )}
                      </section>
                    )}
                    {t.text && (
                      <div className="response-tools">
                        <button
                          aria-label="Copy response"
                          onClick={() =>
                            void navigator.clipboard
                              .writeText(t.text)
                              .then(() => copy(i))
                              .catch(() => fail('Select the response to copy it.'))
                          }
                        >
                          {copied === i ? <Check /> : <Copy />}
                        </button>
                        {'speechSynthesis' in window && (
                          <button
                            aria-label="Read aloud"
                            onClick={() =>
                              speakingMessageId === String(i)
                                ? stopSpeaking()
                                : speak(t.text, String(i))
                            }
                          >
                            {speakingMessageId === String(i) ? <Square /> : <Volume2 />}
                          </button>
                        )}
                        {!t.lesson && t.source !== 'Algebra check' && t.mode !== 'Research' && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              t.source === 'Local lesson'
                                ? setPanel('lessons')
                                : void send(t.q, 'Quiz')
                            }
                          >
                            {t.source === 'Local lesson' ? 'View lessons' : 'Quiz me'}
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                ))}
                {pending && activeTurn === undefined && (
                  <div role="status">
                    <div className="question">{pending}</div>
                    <div className="by">
                      <Loader2 className="spin" />
                      {phase}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="compose-area">
            <div className="mode-row">
              {modes.map((m, i) => {
                const Icon = modeIcons[i]
                return (
                  <button
                    key={m}
                    disabled={busy}
                    aria-pressed={mode === m}
                    onClick={() => changeMode(m)}
                  >
                    <Icon />
                    {m}
                  </button>
                )
              })}
              {scores.length > 0 && (
                <small>
                  {scores.filter(firstTryCorrect).length}/{scores.length} correct on first try
                </small>
              )}
            </div>
            <form
              onSubmit={e => {
                e.preventDefault()
                void send()
              }}
            >
              {mode === 'Research' && (
                <div className="research-strip">
                  <button
                    type="button"
                    onClick={() => setPanel('tools')}
                    disabled={busy}
                    aria-label="Research plugins"
                  >
                    <SlidersHorizontal />
                    {options.autoBrief
                      ? options.autoQuiz
                        ? 'Brief + quiz'
                        : 'Auto brief'
                      : 'Search only'}{' '}
                    <ChevronDown />
                  </button>
                  <span>{options.tools.map(t => providers[t]).join(' · ')}</span>
                </div>
              )}
              {note && mode !== 'Research' && (
                <button type="button" className="attached" onClick={() => attach('')}>
                  <FileText />
                  Notes attached <X />
                </button>
              )}
              <textarea
                aria-label="Message your tutor"
                ref={area}
                disabled={busy && activeTurn === undefined}
                rows={2}
                value={input}
                placeholder={
                  turns.length && mode === 'Research' ? 'Search a public topic…' : prompts[mode]
                }
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    matchMedia('(pointer:fine)').matches
                  ) {
                    e.preventDefault()
                    void send()
                  }
                }}
              />
              {input.length > limit * 0.8 && (
                <div className="text-right text-xs" role="status">
                  {input.length}/{limit}
                </div>
              )}
              <div className="compose-tools">
                {mode !== 'Research' && (
                  <button
                    type="button"
                    title="Attach notes"
                    aria-label="Attach notes"
                    onClick={() => setPanel('notes')}
                  >
                    <Paperclip />
                  </button>
                )}
                <button
                  type="button"
                  title="Graph lab"
                  aria-label="Open graph lab"
                  onClick={() => setPanel('graph')}
                >
                  <LineChart />
                </button>
                <label className="mobile-level">
                  <select
                    aria-label="Level"
                    value={level}
                    onChange={e => chooseLevel(levels[e.target.selectedIndex])}
                  >
                    {levels.map(l => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
                {live && (
                  <button
                    type="button"
                    className="depth-btn"
                    disabled={busy}
                    onClick={() => setPanel('tools')}
                    aria-label="Choose answer style"
                  >
                    <SlidersHorizontal />
                    <span>{options.deep ? 'Deep' : 'Quick'}</span>
                  </button>
                )}
                <span className="push" />
                {isSupported && live && policy?.allowsFeature('microphone') && (
                  <button
                    type="button"
                    aria-label={isListening ? 'Stop listening' : 'Dictate'}
                    onClick={toggleListening}
                  >
                    {isListening ? <Square /> : <Mic />}
                  </button>
                )}
                {pending ? (
                  <button
                    key="stop"
                    type="button"
                    aria-label="Stop"
                    className="send"
                    onClick={event => {
                      // A synchronous abort must never submit the next draft.
                      event.preventDefault()
                      ctrl.current?.abort()
                    }}
                  >
                    <Square />
                  </button>
                ) : (
                  <button
                    key="send"
                    type="submit"
                    aria-label="Send message"
                    disabled={!input.trim() || input.length > limit || loading}
                    className="send"
                  >
                    {mode === 'Research' ? <Search /> : <ArrowUp />}
                  </button>
                )}
              </div>
            </form>
            {problem && (
              <div className="issue" role="alert">
                {problem}{' '}
                {retryQuestion && live && input === retryQuestion && !retryPapers && (
                  <button type="button" disabled={busy} onClick={() => void send()}>
                    Retry answer
                  </button>
                )}
                {retryPapers && mode === 'Research' ? (
                  <button
                    disabled={busy || !live}
                    onClick={() =>
                      void send(
                        'Compare the findings and limits of these abstracts.',
                        'Research',
                        retryPapers
                      )
                    }
                  >
                    Retry comparison
                  </button>
                ) : (
                  <button onClick={() => setPanel('lessons')}>Local lessons</button>
                )}
                <button aria-label="Dismiss" onClick={() => fail('')}>
                  <X />
                </button>
              </div>
            )}
            {reviewNotice && (
              <div className="review-notice" role="status">
                {reviewNotice}
                <button aria-label="Dismiss review message" onClick={() => setReviewNotice('')}>
                  <X />
                </button>
              </div>
            )}
            <div className="fine">
              <button onClick={() => setPanel('privacy')}>
                {mode === 'Research'
                  ? 'Only search public topics · See privacy'
                  : live
                    ? 'AI can make mistakes · Check important answers'
                    : 'Local lessons in English · No AI requests'}{' '}
                <ChevronRight />
              </button>
            </div>
          </div>
          {!turns.length && !pending && (
            <div className="starter-list">
              <h3>{mode === 'Research' ? 'Research topics' : 'Try a topic'}</h3>
              <div>
                {suggestions.map(({ icon: Icon, tag, question, short, topic }, i) => (
                  <button
                    key={tag}
                    className={`starter s${i}`}
                    onClick={() =>
                      void send(mode === 'Research' ? topic : mode === 'Quiz' ? short : question)
                    }
                  >
                    <span>
                      <Icon />
                    </span>
                    <small>{tag}</small>
                    <ArrowUpRight className="push" />
                    <strong>
                      {mode === 'Research' ? topic : mode === 'Quiz' ? short : question}
                    </strong>
                  </button>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
      <dialog
        ref={modal}
        aria-label={panel ? title[panel] : 'Tools'}
        onCancel={() => open(undefined)}
        onPointerDown={e => {
          if (e.target === modal.current) open(undefined)
        }}
      >
        {panel && (
          <div className="dialog-inner">
            <div className="dialog-title">
              <h2>{title[panel]}</h2>
              <button aria-label="Close" onClick={() => open(undefined)}>
                <X />
              </button>
            </div>
            {panel === 'menu' && <div className="menu">{nav}</div>}
            {panel === 'tools' && (
              <>
                <ToolSettings options={options} set={configure} />
                <button className="primary" onClick={() => open(undefined)}>
                  Done
                </button>
              </>
            )}
            {panel === 'offline' && <OfflineTools thread={thread} />}
            {panel === 'history' && (
              <>
                <p>
                  Up to 20 earlier sessions stay in memory until you leave this page. Export any you
                  want to keep.
                </p>
                {sessionList}
              </>
            )}
            {panel === 'review' && (
              <>
                <Suspense fallback={<p role="status">Loading review queue…</p>}>
                  <ReviewPanel
                    key={accountQueue?.owner ?? 'device'}
                    cards={visibleReviews}
                    change={changeReviews}
                    busy={reviewBusy}
                    account={!!accountQueue}
                    owner={accountQueue?.owner}
                    signedIn={auth.isAuthenticated}
                    connect={() => void connectQueue()}
                    disconnect={() => {
                      setAccountQueue(undefined)
                      setReviewNotice(
                        'Browser queue selected. Account cards remain in your account.'
                      )
                    }}
                    importDevice={() => void importDevice()}
                  />
                </Suspense>
                {reviewNotice && <p role="status">{reviewNotice}</p>}
              </>
            )}
            {panel === 'privacy' && (
              <>
                <p>
                  Live AI sends your question and up to two recent AI exchanges from this session to
                  Cloudflare. Attached notes send selected passages instead of history. Remove
                  private details first.
                </p>
                <p>
                  Research sends your public topic to selected search plugins. Only the top excerpts
                  and topic go to AI when you request a brief or quiz. AI may make mistakes. Always
                  check sources and calculations.
                </p>
                <p>
                  Guide checks simple linear equations on your device, including steps written with
                  an arrow. Local lessons are in English. Session history clears when you leave.
                  Voice input may use your browser’s speech service.
                </p>
                <button
                  className="primary"
                  onClick={() => {
                    toggle(!cloud)
                    open(undefined)
                  }}
                >
                  Switch to {cloud ? 'local mode' : 'Live AI'}
                </button>
              </>
            )}
            {panel === 'lessons' && (
              <>
                <p>
                  Read a worked example or select Quiz before opening a topic. Local practice is
                  private and ungraded.
                </p>
                {topics.map(l => (
                  <button
                    className="topic"
                    key={l.id}
                    disabled={busy}
                    onClick={() => pickTopic(l.title)}
                  >
                    <Compass />
                    {l.title}
                    <ChevronRight className="push" />
                  </button>
                ))}
              </>
            )}
            {panel === 'notes' && (
              <>
                <p>
                  Paste text or choose a .txt or .md file. Live AI receives selected excerpts when
                  you send a question. Remove names and private information.
                </p>
                <input
                  aria-label="Choose a notes file"
                  type="file"
                  accept=".txt,.md"
                  onChange={e => void readFile(e.target.files?.[0])}
                />
                <textarea
                  rows={8}
                  aria-label="Study notes"
                  maxLength={50000}
                  value={draft}
                  onChange={e => edit(e.target.value)}
                  placeholder="Paste your class notes here…"
                />
                {notice && <p role="alert">{notice}</p>}
                <div className="actions">
                  <button
                    onClick={() => {
                      edit('')
                      attach('')
                      open(undefined)
                    }}
                  >
                    Remove
                  </button>
                  <button
                    disabled={!noteFile.safeParse(draft).success}
                    className="primary"
                    onClick={() => {
                      attach(draft.trim())
                      if (mode === 'Research') changeMode('Explain')
                      open(undefined)
                    }}
                  >
                    Attach notes
                  </button>
                </div>
              </>
            )}
            {panel === 'graph' && (
              <Suspense fallback={<p role="status">Loading graph lab…</p>}>
                <GraphLab
                  ask={p => {
                    if (mode === 'Research') otherDraft.current = input
                    setInput(p)
                    chooseMode('Explain')
                    open(undefined)
                  }}
                />
              </Suspense>
            )}
          </div>
        )}
      </dialog>
    </div>
  )
}
