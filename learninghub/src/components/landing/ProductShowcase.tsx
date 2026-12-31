import { useState, useEffect, useCallback, useId, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Play,
  Pause,
  ChevronRight,
  Atom,
  Brain,
  Code2,
  RotateCcw,
  CheckCircle2,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react'
import { VideoPlayer, type VideoSource, type VideoCaptionTrack } from '../video/VideoPlayer'

interface ShowcaseChapter {
  id: string
  label: string
  title: string
  summary: string
  metric: string
  href: string
  cta: string
  durationMs: number
  videoSources?: VideoSource[]
  captions?: VideoCaptionTrack[]
  poster?: string
}

const CHAPTERS: ShowcaseChapter[] = [
  {
    id: 'solve',
    label: '01 · Solve',
    title: 'Worked derivations you can test step by step',
    summary:
      'Every physics, math, and core CS question exposes intermediate steps and intuition—never just a lettered answer key.',
    metric: 'Step-verified solutions',
    href: '/practice',
    cta: 'Open free practice',
    durationMs: 6000,
  },
  {
    id: 'tests',
    label: '02 · Assess',
    title: 'Adaptive mock exams built for calm focus',
    summary:
      'Distraction-free exam simulation with certainty-based marking, timer recovery, and topic-level accuracy analytics.',
    metric: 'Zero-distraction CBT',
    href: '/tests-a',
    cta: 'Explore Tests A+',
    durationMs: 6000,
  },
  {
    id: 'sandbox',
    label: '03 · Code',
    title: 'Isolated browser code sandbox with instant feedback',
    summary:
      'Trace algorithms, inspect edge cases, and run scratch code inside an opaque-origin sandbox with timeout protection.',
    metric: 'Sandboxed execution',
    href: '/practice?track=engineering',
    cta: 'Try coding track',
    durationMs: 6000,
  },
  {
    id: 'fsrs',
    label: '04 · Retain',
    title: 'Memory-scheduled revision using FSRS intervals',
    summary:
      'Review concepts right before you would forget them. Each rating updates interval stability automatically—even offline.',
    metric: 'Offline-first PWA',
    href: '/ai-tutor?local=1',
    cta: 'Launch offline tutor',
    durationMs: 6000,
  },
]

function ChapterStage({ chapter }: { chapter: ShowcaseChapter }) {
  if (chapter.videoSources && chapter.videoSources.length > 0) {
    return (
      <VideoPlayer
        sources={chapter.videoSources}
        captions={chapter.captions}
        poster={chapter.poster}
        title={chapter.title}
        lazy
        className="rounded-2xl border border-slate-200 dark:border-slate-700"
      />
    )
  }

  if (chapter.id === 'solve') {
    return (
      <div className="lh-showcase-stage" data-scene="solve" aria-hidden="true">
        <div className="lh-stage-card">
          <div className="lh-stage-pill">
            <Atom size={14} /> Rotational Dynamics
          </div>
          <p className="lh-stage-eq">a = g sin θ / (1 + I / MR²)</p>
          <div className="lh-stage-steps">
            <div className="lh-stage-step is-done">
              <CheckCircle2 size={15} /> Solid sphere moment: I = 2/5 MR²
            </div>
            <div className="lh-stage-step is-done">
              <CheckCircle2 size={15} /> Denominator: 1 + 2/5 = 7/5
            </div>
            <div className="lh-stage-step is-active">
              <Sparkles size={15} /> Result: a = (5/7) g sin θ
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (chapter.id === 'tests') {
    return (
      <div className="lh-showcase-stage" data-scene="tests" aria-hidden="true">
        <div className="lh-stage-card">
          <div className="lh-stage-pill">
            <Brain size={14} /> Topic Readiness
          </div>
          <div className="lh-stage-bars">
            {[
              ['Mechanics', 88],
              ['Electrostatics', 74],
              ['Organic Mechanisms', 62],
              ['Algorithms & Graphs', 91],
            ].map(([name, pct]) => (
              <div key={String(name)} className="lh-stage-bar-row">
                <div>
                  <span>{name}</span>
                  <strong>{pct}%</strong>
                </div>
                <div className="lh-stage-track">
                  <div className="lh-stage-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (chapter.id === 'sandbox') {
    return (
      <div className="lh-showcase-stage" data-scene="sandbox" aria-hidden="true">
        <div className="lh-stage-card lh-stage-code">
          <div className="lh-stage-pill">
            <Code2 size={14} /> Isolated Sandbox
          </div>
          <pre>{`function binarySearch(nums, target) {
  let lo = 0, hi = nums.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (nums[mid] === target) return mid
    nums[mid] < target ? (lo = mid + 1) : (hi = mid - 1)
  }
  return -1
}`}</pre>
          <div className="lh-stage-out">
            <span>Output:</span> index = 2 · O(log n)
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="lh-showcase-stage" data-scene="fsrs" aria-hidden="true">
      <div className="lh-stage-card">
        <div className="lh-stage-pill">
          <RotateCcw size={14} /> FSRS Schedule
        </div>
        <div className="lh-stage-queue">
          {[
            ['Binary Heap Invariants', 'Due now', 'Hard'],
            ['Sn1 vs Sn2 Stereochemistry', 'In 2 days', 'Good'],
            ['Master Theorem Cases', 'In 6 days', 'Easy'],
          ].map(([topic, due, rating]) => (
            <div key={String(topic)} className="lh-stage-qrow">
              <div>
                <strong>{topic}</strong>
                <span>{due}</span>
              </div>
              <em>{rating}</em>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * Interactive, zero-bloat product walkthrough reel for the LearningHub landing page.
 * Renders real `<VideoPlayer />` when media sources are supplied, and defaults to
 * crisp animated interactive scenes with WCAG 2.2.2 play/pause control and full
 * keyboard navigation.
 */
export function ProductShowcase() {
  const headingId = useId()
  const [activeIndex, setActiveIndex] = useState(0)
  const [isAutoPlaying, setIsAutoPlaying] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })
  const [progress, setProgress] = useState(0)

  const activeChapter = CHAPTERS[activeIndex] ?? CHAPTERS[0]!

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setIsAutoPlaying(false)
    }
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  useEffect(() => {
    if (!isAutoPlaying) return
    const stepMs = 100
    const increment = (stepMs / activeChapter.durationMs) * 100
    const timer = window.setInterval(() => {
      setProgress(prev => {
        if (prev + increment >= 100) {
          setActiveIndex(idx => (idx + 1) % CHAPTERS.length)
          return 0
        }
        return prev + increment
      })
    }, stepMs)
    return () => window.clearInterval(timer)
  }, [isAutoPlaying, activeChapter.durationMs])

  const selectChapter = useCallback((idx: number) => {
    setActiveIndex(idx)
    setProgress(0)
  }, [])

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      selectChapter((activeIndex + 1) % CHAPTERS.length)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      selectChapter((activeIndex - 1 + CHAPTERS.length) % CHAPTERS.length)
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="lh-wrap lh-showcase lh-reveal-on-scroll lh-cv-section"
    >
      <div className="lh-showcase-head">
        <div>
          <h2 id={headingId}>See how LearningHub works</h2>
          <p>Step through the study workflow—from first derivation to long-term recall.</p>
        </div>
        <button
          type="button"
          onClick={() => setIsAutoPlaying(prev => !prev)}
          className="lh-outline lh-showcase-toggle"
        >
          {isAutoPlaying ? (
            <>
              <Pause size={16} aria-hidden="true" /> Pause walkthrough
            </>
          ) : (
            <>
              <Play size={16} aria-hidden="true" /> Play walkthrough
            </>
          )}
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Workflow chapters"
        onKeyDown={handleKeyDown}
        className="lh-showcase-tabs"
      >
        {CHAPTERS.map((chapter, idx) => {
          const selected = idx === activeIndex
          return (
            <button
              key={chapter.id}
              type="button"
              role="tab"
              id={`showcase-tab-${chapter.id}`}
              aria-selected={selected}
              aria-controls={`showcase-panel-${chapter.id}`}
              onClick={() => selectChapter(idx)}
              className="lh-showcase-tab"
            >
              <span className="lh-showcase-tab-label">{chapter.label}</span>
              <span className="lh-showcase-tab-track" aria-hidden="true">
                <span
                  className="lh-showcase-tab-fill"
                  style={{
                    transform: `scaleX(${
                      selected ? (isAutoPlaying ? progress / 100 : 1) : idx < activeIndex ? 1 : 0
                    })`,
                  }}
                />
              </span>
            </button>
          )
        })}
      </div>

      <div
        role="tabpanel"
        id={`showcase-panel-${activeChapter.id}`}
        aria-labelledby={`showcase-tab-${activeChapter.id}`}
        className="lh-showcase-body"
      >
        <div className="lh-showcase-info" key={`info-${activeChapter.id}`}>
          <span className="lh-showcase-metric">{activeChapter.metric}</span>
          <h3>{activeChapter.title}</h3>
          <p>{activeChapter.summary}</p>
          <div className="lh-showcase-actions">
            <Link to={activeChapter.href} className="lh-button inline-flex">
              {activeChapter.cta} <ChevronRight size={17} aria-hidden="true" />
            </Link>
            <Link to="/auth?mode=signup" className="lh-outline inline-flex">
              Create free account <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="lh-showcase-media" key={`media-${activeChapter.id}`}>
          <ChapterStage chapter={activeChapter} />
        </div>
      </div>
    </section>
  )
}
export default ProductShowcase
