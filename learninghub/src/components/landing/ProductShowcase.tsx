import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { Link } from 'react-router-dom'
import {
  Play,
  Pause,
  ChevronRight,
  ChevronLeft,
  Atom,
  Brain,
  Code2,
  RotateCcw,
  ArrowUpRight,
  Film,
  FlaskConical,
} from 'lucide-react'
import type { VideoCaptionTrack, VideoChapter, VideoSource } from '../video/VideoPlayer'

const LazyVideoPlayer = lazy(() =>
  import('../video/VideoPlayer').then(mod => ({ default: mod.VideoPlayer }))
)

const SHOWCASE_SOURCES: VideoSource[] = [
  { src: '/showcase/learninghub-showcase.mp4', type: 'video/mp4', label: '540p' },
]

const SHOWCASE_CAPTIONS: VideoCaptionTrack[] = [
  {
    src: '/showcase/learninghub-showcase.vtt',
    srclang: 'en',
    label: 'English',
    default: true,
  },
]

const SHOWCASE_CHAPTERS: VideoChapter[] = [
  { time: 0, title: '01 · Solve' },
  { time: 3, title: '02 · Assess' },
  { time: 6, title: '03 · Code' },
  { time: 9, title: '04 · Retain' },
]

interface ShowcaseChapter {
  id: 'solve' | 'tests' | 'sandbox' | 'fsrs'
  label: string
  title: string
  summary: string
  metric: string
  href: string
  cta: string
  durationMs: number
}

const CHAPTERS: ShowcaseChapter[] = [
  {
    id: 'solve',
    label: '01 · Solve',
    title: 'Worked derivations you can test step by step',
    summary:
      'Every physics, math, and core CS question exposes intermediate steps and intuition—never just a lettered answer key.',
    metric: 'Interactive physics lab',
    href: '/practice',
    cta: 'Open free practice',
    durationMs: 7000,
  },
  {
    id: 'tests',
    label: '02 · Assess',
    title: 'Adaptive mock exams built for calm focus',
    summary:
      'Distraction-free exam simulation with certainty-based marking, timer recovery, and IRT topic-level readiness modeling.',
    metric: 'Live IRT curve',
    href: '/tests-a',
    cta: 'Explore Tests A+',
    durationMs: 7000,
  },
  {
    id: 'sandbox',
    label: '03 · Code',
    title: 'Isolated browser code sandbox with instant feedback',
    summary:
      'Trace algorithms, inspect edge cases, and run scratch code inside an opaque-origin sandbox with timeout protection.',
    metric: 'Pointer-by-pointer trace',
    href: '/practice?track=engineering',
    cta: 'Try coding track',
    durationMs: 7000,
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
    durationMs: 7000,
  },
]

/* ===================== 01 · SOLVE (ROLLING PHYSICS) ===================== */

export type RollingShapeId = 'sphere' | 'disk' | 'hoop'

interface RollingShape {
  id: RollingShapeId
  label: string
  c: number
  ratioText: string
}

const ROLLING_SHAPES: RollingShape[] = [
  { id: 'sphere', label: 'Solid sphere', c: 2 / 5, ratioText: '2/5' },
  { id: 'disk', label: 'Solid disk', c: 1 / 2, ratioText: '1/2' },
  { id: 'hoop', label: 'Thin hoop', c: 1, ratioText: '1' },
]

const SOLVE_STEPS = [
  '1. Free-body setup',
  '2. Energy conservation',
  '3. Rotational inertia',
  '4. Linear acceleration',
] as const

const GRAVITY = 9.81
const RAMP_LENGTH_M = 2.0

export function computeRollingPhysics(shapeId: RollingShapeId, angleDeg: number) {
  const shape = ROLLING_SHAPES.find(s => s.id === shapeId) ?? ROLLING_SHAPES[0]!
  const clampedAngle = Math.min(45, Math.max(10, angleDeg))
  const rad = (clampedAngle * Math.PI) / 180
  const accel = (GRAVITY * Math.sin(rad)) / (1 + shape.c)
  const transShare = 1 / (1 + shape.c)
  const rotShare = shape.c / (1 + shape.c)
  const speedAtBase = Math.sqrt(2 * accel * RAMP_LENGTH_M)
  return { shape, angleDeg: clampedAngle, accel, transShare, rotShare, speedAtBase }
}

function SolveMiniLab({ onInteract }: { onInteract: () => void }) {
  const [step, setStep] = useState(0)
  const [shapeId, setShapeId] = useState<RollingShapeId>('sphere')
  const [angleDeg, setAngleDeg] = useState(20)
  const angleInputId = useId()

  const physics = useMemo(() => computeRollingPhysics(shapeId, angleDeg), [shapeId, angleDeg])

  // Ramp geometry tilted dynamically to angleDeg inside 360x148 viewBox
  const x0 = 40
  const y0 = 122
  const rampPx = 264
  const rad = (physics.angleDeg * Math.PI) / 180
  const x1 = x0 + Math.cos(rad) * rampPx
  const y1 = y0 - Math.sin(rad) * rampPx
  const r = 18

  // Position along ramp according to selected derivation step (rolls downhill as step advances)
  const progress = step / (SOLVE_STEPS.length - 1)
  const frac = 0.8 - 0.56 * progress
  const dx = x1 - x0
  const dy = y1 - y0
  const nx = dy / rampPx
  const ny = -dx / rampPx
  const cx = x0 + dx * frac + nx * r
  const cy = y0 + dy * frac + ny * r
  const rollAngleDeg = -(((0.8 - frac) * rampPx) / r) * (180 / Math.PI)

  const stepDetail = [
    `Gravity pulls mg sin ${physics.angleDeg}° downslope while static friction provides torque.`,
    `mgh = ½mv² + ½Iω² links downhill drop to both translational and rotational kinetic energy.`,
    `${physics.shape.label}: I = ${physics.shape.ratioText} MR² → ${(physics.transShare * 100).toFixed(0)}% translational / ${(physics.rotShare * 100).toFixed(0)}% rotational KE.`,
    `a = g sin(${physics.angleDeg}°) / (1 + ${physics.shape.ratioText}) = ${physics.accel.toFixed(2)} m/s² · base speed v = ${physics.speedAtBase.toFixed(2)} m/s.`,
  ][step]

  return (
    <div className="lh-showcase-stage" data-scene="solve">
      <div className="lh-stage-card lh-lab-card">
        <div className="lh-lab-head">
          <div className="lh-stage-pill">
            <Atom size={14} aria-hidden="true" /> Rotational Dynamics Lab
          </div>
          <span className="lh-lab-readout" data-testid="solve-accel">
            a = {physics.accel.toFixed(2)} m/s²
          </span>
        </div>

        <svg
          viewBox="0 0 360 148"
          className="lh-lab-ramp"
          role="img"
          aria-label={`${physics.shape.label} rolling down a ${physics.angleDeg}° incline at step ${step + 1} of 4`}
        >
          <polygon points={`${x0},${y0} ${x1},${y1} ${x1},${y0}`} className="lh-lab-wedge" />
          <line x1={x0} y1={y0} x2={x1} y2={y1} className="lh-lab-ramp-edge" />
          <path
            d={`M ${x0 + 36} ${y0} A 36 36 0 0 0 ${x0 + 36 * Math.cos(rad)} ${y0 - 36 * Math.sin(rad)}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            opacity="0.65"
          />
          <text x={x0 + 46} y={y0 - 8} className="lh-lab-svg-label">
            θ = {physics.angleDeg}°
          </text>

          <g>
            <circle
              cx={cx}
              cy={cy}
              r={r}
              className={`lh-lab-body lh-lab-body--${physics.shape.id}`}
            />
            {physics.shape.id === 'hoop' && (
              <circle cx={cx} cy={cy} r={r - 5} className="lh-lab-hoop-hole" />
            )}
            <g
              style={{
                transform: `rotate(${rollAngleDeg}deg)`,
                transformOrigin: `${cx}px ${cy}px`,
              }}
            >
              <line
                x1={cx}
                y1={cy}
                x2={cx + r - 2}
                y2={cy}
                stroke="#573e21"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {physics.shape.id === 'disk' && (
                <line
                  x1={cx}
                  y1={cy}
                  x2={cx}
                  y2={cy - r + 2}
                  stroke="#573e21"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  opacity="0.65"
                />
              )}
            </g>
            <circle cx={cx} cy={cy} r="2.2" fill="#573e21" />
            <text x={cx - 4} y={cy - r - 6} className="lh-lab-svg-r">
              R
            </text>
          </g>
        </svg>

        <div className="lh-lab-shapes" role="group" aria-label="Rolling object shape">
          {ROLLING_SHAPES.map(shape => (
            <button
              key={shape.id}
              type="button"
              aria-pressed={shapeId === shape.id}
              className="lh-lab-chip"
              onClick={() => {
                onInteract()
                setShapeId(shape.id)
              }}
            >
              {shape.label}
              <small>c={shape.ratioText}</small>
            </button>
          ))}
        </div>

        <div className="lh-lab-slider-row">
          <label htmlFor={angleInputId}>
            Incline angle θ <strong>{physics.angleDeg}°</strong>
          </label>
          <input
            id={angleInputId}
            type="range"
            min={10}
            max={45}
            step={1}
            value={angleDeg}
            onChange={e => {
              onInteract()
              setAngleDeg(Number(e.target.value))
            }}
          />
        </div>

        <div className="lh-lab-metrics">
          <span>
            Trans KE: <strong>{Math.round(physics.transShare * 100)}%</strong>
          </span>
          <span>
            Rot KE: <strong>{Math.round(physics.rotShare * 100)}%</strong>
          </span>
          <span>
            v (2.0 m): <strong>{physics.speedAtBase.toFixed(2)} m/s</strong>
          </span>
        </div>

        <div className="lh-lab-steps" role="group" aria-label="Derivation steps">
          {SOLVE_STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              aria-pressed={step === idx}
              className={`lh-stage-step lh-lab-step-btn ${idx < step ? 'is-done' : ''} ${idx === step ? 'is-active' : ''}`}
              onClick={() => {
                onInteract()
                setStep(idx)
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <p className="lh-lab-caption" role="status">
          {stepDetail}
        </p>
      </div>
    </div>
  )
}

/* ===================== 02 · ASSESS (IRT MODEL) ===================== */

const IRT_TOPICS = [
  { name: 'Kinematics', b: -1.2 },
  { name: 'Electrostatics', b: -0.2 },
  { name: 'Organic Mechanisms', b: 0.7 },
  { name: 'Algorithms & Graphs', b: 1.6 },
] as const

export function computeIrtProbability(theta: number, b: number): number {
  return 1 / (1 + Math.exp(-(theta - b)))
}

function AssessMiniLab({ onInteract }: { onInteract: () => void }) {
  const [theta, setTheta] = useState(0.4)
  const thetaInputId = useId()

  const plotW = 320
  const plotH = 112
  const padL = 28
  const padR = 14
  const padT = 14
  const padB = 22

  const mapX = (val: number) => padL + ((val + 3.5) / 7) * (plotW - padL - padR)
  const mapY = (p: number) => padT + (1 - p) * (plotH - padT - padB)

  const curvePath = useMemo(() => {
    const pts: string[] = []
    for (let i = 0; i <= 56; i++) {
      const bVal = -3.5 + (7 * i) / 56
      const pVal = computeIrtProbability(theta, bVal)
      pts.push(`${i === 0 ? 'M' : 'L'} ${mapX(bVal).toFixed(1)} ${mapY(pVal).toFixed(1)}`)
    }
    return pts.join(' ')
  }, [theta])

  const markerX = mapX(theta)

  return (
    <div className="lh-showcase-stage" data-scene="tests">
      <div className="lh-stage-card lh-lab-card">
        <div className="lh-lab-head">
          <div className="lh-stage-pill">
            <Brain size={14} aria-hidden="true" /> Adaptive IRT Readiness
          </div>
          <span className="lh-lab-readout">
            θ = {theta >= 0 ? `+${theta.toFixed(1)}` : theta.toFixed(1)}
          </span>
        </div>

        <svg
          viewBox={`0 0 ${plotW} ${plotH}`}
          className="lh-lab-chart"
          role="img"
          aria-label={`IRT logistic curve at learner ability theta ${theta.toFixed(1)}`}
        >
          <line x1={padL} y1={padT} x2={padL} y2={plotH - padB} className="lh-chart-axis" />
          <line
            x1={padL}
            y1={plotH - padB}
            x2={plotW - padR}
            y2={plotH - padB}
            className="lh-chart-axis"
          />
          <line
            x1={padL}
            y1={mapY(0.5)}
            x2={plotW - padR}
            y2={mapY(0.5)}
            className="lh-chart-guide"
          />
          <text x={2} y={mapY(0.95) + 3} className="lh-lab-svg-micro">
            100%
          </text>
          <text x={4} y={mapY(0.5) + 3} className="lh-lab-svg-micro">
            50%
          </text>
          <text x={padL} y={plotH - 6} className="lh-lab-svg-micro">
            -3
          </text>
          <text x={mapX(0) - 3} y={plotH - 6} className="lh-lab-svg-micro">
            b=0
          </text>
          <text x={plotW - padR - 12} y={plotH - 6} className="lh-lab-svg-micro">
            +3
          </text>

          <path d={curvePath} className="lh-chart-curve" fill="none" />
          <line x1={markerX} y1={padT} x2={markerX} y2={plotH - padB} className="lh-chart-marker" />
          {IRT_TOPICS.map(topic => {
            const p = computeIrtProbability(theta, topic.b)
            return (
              <circle
                key={topic.name}
                cx={mapX(topic.b)}
                cy={mapY(p)}
                r="4.2"
                className="lh-chart-dot"
              />
            )
          })}
        </svg>

        <div className="lh-lab-slider-row">
          <label htmlFor={thetaInputId}>
            Ability θ (P = 1 / (1 + e<sup>-(θ - b)</sup>))
            <strong>{theta >= 0 ? `+${theta.toFixed(1)}` : theta.toFixed(1)}</strong>
          </label>
          <input
            id={thetaInputId}
            type="range"
            min={-3}
            max={3}
            step={0.1}
            value={theta}
            onChange={e => {
              onInteract()
              setTheta(Number(e.target.value))
            }}
          />
        </div>

        <div className="lh-stage-bars">
          {IRT_TOPICS.map(topic => {
            const pct = Math.round(computeIrtProbability(theta, topic.b) * 100)
            return (
              <div key={topic.name} className="lh-stage-bar-row">
                <div>
                  <span>
                    {topic.name}{' '}
                    <small className="lh-lab-muted">
                      (b={topic.b >= 0 ? `+${topic.b}` : topic.b})
                    </small>
                  </span>
                  <strong data-testid={`irt-${topic.name.toLowerCase().split(' ')[0]}`}>
                    {pct}%
                  </strong>
                </div>
                <div className="lh-stage-track">
                  <div className="lh-stage-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/* ===================== 03 · CODE (BINARY SEARCH TRACE) ===================== */

const BS_ARRAY = [2, 5, 8, 12, 16, 23, 38, 47] as const
const BS_TARGETS = [5, 16, 23, 38, 19] as const

export interface BinarySearchStep {
  stepNumber: number
  lo: number
  mid: number
  hi: number
  value: number
  comparison: 'match' | 'too-low' | 'too-high'
  foundIndex: number | null
  notFound: boolean
  eliminated: number[]
}

export function binarySearchTrace(nums: readonly number[], target: number): BinarySearchStep[] {
  const steps: BinarySearchStep[] = []
  let lo = 0
  let hi = nums.length - 1

  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const value = nums[mid]!
    const eliminated: number[] = []
    for (let i = 0; i < nums.length; i++) {
      if (i < lo || i > hi) eliminated.push(i)
    }

    if (value === target) {
      steps.push({
        stepNumber: steps.length + 1,
        lo,
        mid,
        hi,
        value,
        comparison: 'match',
        foundIndex: mid,
        notFound: false,
        eliminated,
      })
      break
    }

    const tooLow = value < target
    const nextLo = tooLow ? mid + 1 : lo
    const nextHi = tooLow ? hi : mid - 1
    steps.push({
      stepNumber: steps.length + 1,
      lo,
      mid,
      hi,
      value,
      comparison: tooLow ? 'too-low' : 'too-high',
      foundIndex: null,
      notFound: nextLo > nextHi,
      eliminated,
    })

    lo = nextLo
    hi = nextHi
  }

  return steps
}

function CodeMiniLab({ onInteract }: { onInteract: () => void }) {
  const [target, setTarget] = useState<number>(23)
  const [stepIdx, setStepIdx] = useState(0)

  const trace = useMemo(() => binarySearchTrace(BS_ARRAY, target), [target])
  const current = trace[Math.min(stepIdx, trace.length - 1)]!

  const statusText =
    current.foundIndex !== null
      ? `Found ${target} at index ${current.foundIndex} in ${current.stepNumber} ${current.stepNumber === 1 ? 'step' : 'steps'}`
      : current.notFound
        ? `Not found after ${current.stepNumber} steps (nums[${current.mid}]=${current.value} exhausted search window)`
        : current.comparison === 'too-low'
          ? `nums[${current.mid}] = ${current.value} < ${target} → move lo = ${current.mid + 1}`
          : `nums[${current.mid}] = ${current.value} > ${target} → move hi = ${current.mid - 1}`

  return (
    <div className="lh-showcase-stage" data-scene="sandbox">
      <div className="lh-stage-card lh-lab-card lh-stage-code">
        <div className="lh-lab-head">
          <div className="lh-stage-pill">
            <Code2 size={14} aria-hidden="true" /> Binary Search Trace
          </div>
          <span className="lh-lab-readout">
            Step {current.stepNumber} / {trace.length}
          </span>
        </div>

        <div className="lh-lab-targets" role="group" aria-label="Search target value">
          <span className="lh-lab-muted">target:</span>
          {BS_TARGETS.map(val => (
            <button
              key={val}
              type="button"
              aria-pressed={target === val}
              className="lh-lab-chip"
              onClick={() => {
                onInteract()
                setTarget(val)
                setStepIdx(0)
              }}
            >
              {val}
            </button>
          ))}
        </div>

        <div className="lh-bs-grid" aria-label="Sorted array search window">
          {BS_ARRAY.map((val, idx) => {
            const isEliminated = current.eliminated.includes(idx)
            const isMid = idx === current.mid
            const isMatch = current.foundIndex === idx
            const tags: string[] = []
            if (idx === current.lo) tags.push('lo')
            if (isMid) tags.push('mid')
            if (idx === current.hi) tags.push('hi')

            return (
              <div
                key={val}
                className={`lh-bs-cell ${isEliminated ? 'is-eliminated' : ''} ${isMid ? 'is-mid' : ''} ${isMatch ? 'is-match' : ''}`}
                data-index={idx}
              >
                <div className="lh-bs-tags">
                  {tags.map(t => (
                    <span key={t} className={`lh-bs-tag lh-bs-tag--${t}`}>
                      {t}
                    </span>
                  ))}
                </div>
                <strong>{val}</strong>
                <small>{idx}</small>
              </div>
            )
          })}
        </div>

        <div className="lh-lab-controls">
          <button
            type="button"
            className="lh-lab-btn"
            disabled={stepIdx === 0}
            onClick={() => {
              onInteract()
              setStepIdx(i => Math.max(0, i - 1))
            }}
          >
            <ChevronLeft size={14} aria-hidden="true" /> Step Back
          </button>
          <button
            type="button"
            className="lh-lab-btn lh-lab-btn--primary"
            disabled={stepIdx >= trace.length - 1}
            onClick={() => {
              onInteract()
              setStepIdx(i => Math.min(trace.length - 1, i + 1))
            }}
          >
            Step Forward <ChevronRight size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="lh-lab-btn"
            onClick={() => {
              onInteract()
              setStepIdx(0)
            }}
          >
            <RotateCcw size={13} aria-hidden="true" /> Reset
          </button>
        </div>

        <div
          className={`lh-stage-out lh-bs-status ${current.foundIndex !== null ? 'is-found' : current.notFound ? 'is-miss' : ''}`}
          role="status"
        >
          {statusText}
        </div>
      </div>
    </div>
  )
}

/* ===================== 04 · RETAIN (FSRS SCHEDULER) ===================== */

export type FsrsRating = 'again' | 'hard' | 'good' | 'easy'

export interface FsrsCardState {
  stability: number
  difficulty: number
  reps: number
  lapses: number
  lastRating: FsrsRating | null
}

const INITIAL_FSRS_STATE: FsrsCardState = {
  stability: 2.0,
  difficulty: 5.0,
  reps: 1,
  lapses: 0,
  lastRating: null,
}

export function previewFsrsRating(
  state: FsrsCardState,
  rating: FsrsRating
): { stability: number; difficulty: number } {
  const { stability: s, difficulty: d } = state
  if (rating === 'again') {
    return {
      stability: Math.round(Math.max(0.4, Math.min(2.0, s * 0.32)) * 100) / 100,
      difficulty: Math.round(Math.min(10, d + 1.1) * 10) / 10,
    }
  }
  if (rating === 'hard') {
    return {
      stability: Math.round(Math.max(1.0, s * (1.2 + (11 - d) * 0.04)) * 100) / 100,
      difficulty: Math.round(Math.min(10, d + 0.5) * 10) / 10,
    }
  }
  if (rating === 'good') {
    return {
      stability: Math.round(Math.max(2.0, s * (1.85 + (11 - d) * 0.14)) * 100) / 100,
      difficulty: Math.round(Math.max(1, d - 0.1) * 10) / 10,
    }
  }
  return {
    stability: Math.round(Math.max(4.0, s * (2.7 + (11 - d) * 0.24)) * 100) / 100,
    difficulty: Math.round(Math.max(1, d - 0.9) * 10) / 10,
  }
}

export function applyFsrsRating(state: FsrsCardState, rating: FsrsRating): FsrsCardState {
  const next = previewFsrsRating(state, rating)
  return {
    stability: next.stability,
    difficulty: next.difficulty,
    reps: state.reps + 1,
    lapses: rating === 'again' ? state.lapses + 1 : state.lapses,
    lastRating: rating,
  }
}

export function formatInterval(days: number): string {
  if (days < 1) return `${Math.max(1, Math.round(days * 24))}h`
  return `${Math.round(days)}d`
}

const RATING_BUTTONS: Array<{ id: FsrsRating; label: string }> = [
  { id: 'again', label: 'Again' },
  { id: 'hard', label: 'Hard' },
  { id: 'good', label: 'Good' },
  { id: 'easy', label: 'Easy' },
]

function RetainMiniLab({ onInteract }: { onInteract: () => void }) {
  const [card, setCard] = useState<FsrsCardState>(INITIAL_FSRS_STATE)

  const plotW = 320
  const plotH = 104
  const padL = 32
  const padR = 14
  const padT = 12
  const padB = 22
  const maxDay = Math.max(30, Math.ceil(card.stability * 1.4))

  const mapX = (day: number) => padL + (day / maxDay) * (plotW - padL - padR)
  const mapY = (r: number) => padT + ((1 - r) / 0.5) * (plotH - padT - padB)

  const decayPath = useMemo(() => {
    const pts: string[] = []
    for (let i = 0; i <= 50; i++) {
      const t = (maxDay * i) / 50
      const r = Math.max(0.5, Math.pow(1 + t / (9 * card.stability), -1))
      pts.push(`${i === 0 ? 'M' : 'L'} ${mapX(t).toFixed(1)} ${mapY(r).toFixed(1)}`)
    }
    return pts.join(' ')
  }, [card.stability, maxDay])

  const targetX = mapX(Math.min(maxDay, card.stability))
  const targetY = mapY(0.9)

  return (
    <div className="lh-showcase-stage" data-scene="fsrs">
      <div className="lh-stage-card lh-lab-card">
        <div className="lh-lab-head">
          <div className="lh-stage-pill">
            <RotateCcw size={14} aria-hidden="true" /> FSRS Retention Lab
          </div>
          <button
            type="button"
            className="lh-lab-reset-link"
            onClick={() => {
              onInteract()
              setCard(INITIAL_FSRS_STATE)
            }}
          >
            Reset card
          </button>
        </div>

        <div className="lh-lab-metrics" role="status">
          <span>
            Stability: <strong data-testid="fsrs-stability">{card.stability.toFixed(1)}d</strong>
          </span>
          <span>
            Difficulty: <strong>{card.difficulty.toFixed(1)}/10</strong>
          </span>
          <span>
            Reps: <strong>{card.reps}</strong> · Lapses: <strong>{card.lapses}</strong>
          </span>
        </div>

        <svg
          viewBox={`0 0 ${plotW} ${plotH}`}
          className="lh-lab-chart"
          role="img"
          aria-label={`Forgetting curve with stability ${card.stability.toFixed(1)} days`}
        >
          <line x1={padL} y1={padT} x2={padL} y2={plotH - padB} className="lh-chart-axis" />
          <line
            x1={padL}
            y1={plotH - padB}
            x2={plotW - padR}
            y2={plotH - padB}
            className="lh-chart-axis"
          />
          <line
            x1={padL}
            y1={targetY}
            x2={plotW - padR}
            y2={targetY}
            className="lh-chart-guide-emerald"
          />
          <text x={3} y={targetY + 3} className="lh-lab-svg-micro">
            90%
          </text>
          <text x={3} y={mapY(0.55) + 3} className="lh-lab-svg-micro">
            55%
          </text>
          <text x={padL} y={plotH - 6} className="lh-lab-svg-micro">
            0d
          </text>
          <text x={plotW - padR - 20} y={plotH - 6} className="lh-lab-svg-micro">
            {maxDay}d
          </text>
          <path d={decayPath} className="lh-chart-curve" fill="none" />
          <line
            x1={targetX}
            y1={targetY}
            x2={targetX}
            y2={plotH - padB}
            className="lh-chart-marker"
          />
          <circle cx={targetX} cy={targetY} r="4.2" className="lh-chart-dot-emerald" />
        </svg>

        <div className="lh-fsrs-ratings" role="group" aria-label="Rate this card">
          {RATING_BUTTONS.map(btn => {
            const preview = previewFsrsRating(card, btn.id)
            return (
              <button
                key={btn.id}
                type="button"
                className={`lh-fsrs-btn lh-fsrs-btn--${btn.id}`}
                aria-pressed={card.lastRating === btn.id}
                onClick={() => {
                  onInteract()
                  setCard(prev => applyFsrsRating(prev, btn.id))
                }}
              >
                <strong>{btn.label}</strong>
                <span>{formatInterval(preview.stability)}</span>
              </button>
            )
          })}
        </div>

        <p className="lh-lab-caption">
          Illustrative FSRS preview · R(t) = (1 + t / (9 · S))⁻¹ hits 90% recall at t = S.
        </p>
      </div>
    </div>
  )
}

function ChapterStage({
  chapter,
  onInteract,
}: {
  chapter: ShowcaseChapter
  onInteract: () => void
}) {
  if (chapter.id === 'solve') return <SolveMiniLab onInteract={onInteract} />
  if (chapter.id === 'tests') return <AssessMiniLab onInteract={onInteract} />
  if (chapter.id === 'sandbox') return <CodeMiniLab onInteract={onInteract} />
  return <RetainMiniLab onInteract={onInteract} />
}

/**
 * Interactive, zero-bloat product walkthrough reel for the LearningHub landing page.
 * Defaults to 4 genuinely interactive mini-labs with GPU CSS progress bars (zero
 * `setInterval` polling), WAI-ARIA roving tabIndex navigation, WCAG 2.2.2 play/pause
 * control, and an optional lazy-loaded 12s H.264 showcase reel behind a secondary tab.
 */
export function ProductShowcase() {
  const headingId = useId()
  const [mode, setMode] = useState<'labs' | 'reel'>('labs')
  const [activeIndex, setActiveIndex] = useState(0)
  const [runToken, setRunToken] = useState(0)
  const [isAutoPlaying, setIsAutoPlaying] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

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

  const pauseAutoPlay = useCallback(() => {
    setIsAutoPlaying(false)
  }, [])

  const selectChapter = useCallback((idx: number, moveFocus = false) => {
    setActiveIndex(idx)
    setRunToken(tok => tok + 1)
    if (moveFocus) {
      tabRefs.current[idx]?.focus()
    }
  }, [])

  const handleAdvance = useCallback(() => {
    setActiveIndex(idx => (idx + 1) % CHAPTERS.length)
    setRunToken(tok => tok + 1)
  }, [])

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      selectChapter((activeIndex + 1) % CHAPTERS.length, true)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      selectChapter((activeIndex - 1 + CHAPTERS.length) % CHAPTERS.length, true)
    } else if (e.key === 'Home') {
      e.preventDefault()
      selectChapter(0, true)
    } else if (e.key === 'End') {
      e.preventDefault()
      selectChapter(CHAPTERS.length - 1, true)
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="lh-wrap lh-showcase lh-cq-panel lh-reveal-on-scroll lh-cv-section"
    >
      <div className="lh-showcase-head lh-cq-split-card">
        <div>
          <h2 id={headingId}>See how LearningHub works</h2>
          <p>Step through the study workflow—from first derivation to long-term recall.</p>
        </div>
        <div className="lh-showcase-head-controls">
          <div className="lh-switch lh-showcase-mode" role="group" aria-label="Showcase view mode">
            <button type="button" aria-pressed={mode === 'labs'} onClick={() => setMode('labs')}>
              <FlaskConical size={15} aria-hidden="true" />
              Interactive Mini-Labs
            </button>
            <button
              type="button"
              aria-pressed={mode === 'reel'}
              onClick={() => {
                setMode('reel')
                setIsAutoPlaying(false)
              }}
            >
              <Film size={15} aria-hidden="true" />
              Watch 12s Reel
            </button>
          </div>
          {mode === 'labs' && (
            <button
              type="button"
              onClick={() => setIsAutoPlaying(prev => !prev)}
              aria-label={
                isAutoPlaying ? 'Pause showcase auto-advance' : 'Play showcase auto-advance'
              }
              className="lh-outline lh-showcase-toggle"
            >
              {isAutoPlaying ? (
                <>
                  <Pause size={16} aria-hidden="true" /> Pause
                </>
              ) : (
                <>
                  <Play size={16} aria-hidden="true" /> Play
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {mode === 'reel' ? (
        <div className="lh-showcase-reel-frame">
          <Suspense
            fallback={
              <div className="lh-showcase-reel-loading" role="status">
                Loading 12s showcase reel…
              </div>
            }
          >
            <LazyVideoPlayer
              sources={SHOWCASE_SOURCES}
              captions={SHOWCASE_CAPTIONS}
              chapters={SHOWCASE_CHAPTERS}
              title="LearningHub 12-second product overview"
              description="Interactive Solve, Assess, Code, and Retain study workflow."
              durationLabel="0:12"
              width={960}
              height={540}
              lazy
              className="rounded-2xl border border-slate-200 dark:border-slate-700"
            />
          </Suspense>
        </div>
      ) : (
        <>
          <div
            role="tablist"
            aria-label="Workflow chapters"
            onKeyDown={handleKeyDown}
            className="lh-showcase-tabs"
          >
            {CHAPTERS.map((chapter, idx) => {
              const selected = idx === activeIndex
              const fillState = selected ? 'active' : idx < activeIndex ? 'done' : 'idle'
              return (
                <button
                  key={chapter.id}
                  ref={el => {
                    tabRefs.current[idx] = el
                  }}
                  type="button"
                  role="tab"
                  id={`showcase-tab-${chapter.id}`}
                  aria-selected={selected}
                  aria-controls={`showcase-panel-${chapter.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectChapter(idx)}
                  className="lh-showcase-tab"
                >
                  <span className="lh-showcase-tab-label">{chapter.label}</span>
                  <span className="lh-showcase-tab-track" aria-hidden="true">
                    <span
                      key={selected ? `${chapter.id}-${runToken}` : chapter.id}
                      data-state={fillState}
                      className={`lh-showcase-tab-fill ${selected ? 'is-running' : ''}`}
                      style={
                        selected
                          ? {
                              animationDuration: `${chapter.durationMs}ms`,
                              animationPlayState: isAutoPlaying ? 'running' : 'paused',
                            }
                          : undefined
                      }
                      onAnimationEnd={selected && isAutoPlaying ? handleAdvance : undefined}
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
              <ChapterStage chapter={activeChapter} onInteract={pauseAutoPlay} />
            </div>
          </div>
        </>
      )}
    </section>
  )
}
export default ProductShowcase
