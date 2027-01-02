import { Summit } from './Summit'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Atom,
  Check,
  Code2,
  Play,
  RotateCcw,
  ChevronRight,
  Lightbulb,
} from 'lucide-react'

type Track = 'competitive' | 'engineering'
interface HeroSectionProps {
  onStartFree: (track: Track) => void
  onViewDemo: () => void
  activeTrack?: Track
  onTrackChange?: (track: Track) => void
}

type InclineState = 'idle' | 'rolling' | 'wrong'

function Incline({ state }: { state: InclineState }) {
  return (
    <svg viewBox="0 0 352 112" className="lh-ramp" data-state={state} aria-hidden="true">
      <defs>
        <radialGradient id="ball" cx=".32" cy=".2" r=".78">
          <stop stopColor="#fff4ad" />
          <stop offset=".54" stopColor="#ffce58" />
          <stop offset="1" stopColor="#ef982d" />
        </radialGradient>
        <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 8 8 0" className="lh-ramp-hatch" />
        </pattern>
      </defs>
      <path
        d="M40 94 303 19v75Z"
        fill="url(#hatch)"
        className="lh-ramp-wedge"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
      <path d="M91 94a52 52 0 0 0-2-14" className="lh-ramp-angle" fill="none" strokeWidth="2" />
      <path d="M40 94 303 19" className="lh-ramp-surface" strokeWidth="3" strokeLinecap="round" />
      <g className="lh-ball-trail">
        <path d="M220 20l18-5" stroke="#5543db" strokeWidth="1.8" strokeLinecap="round" />
        <path
          d="M214 34l14-4"
          stroke="#5543db"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.65"
        />
      </g>
      <g className="lh-ball">
        <circle cx="193" cy="26" r="23" fill="url(#ball)" stroke="#df8618" strokeWidth="1.4" />
        <g className="lh-ball-spoke">
          <path d="M193 26h23" stroke="#573e21" strokeWidth="1.5" />
        </g>
        <circle cx="193" cy="26" r="2" fill="#573e21" />
        <text x="199" y="21" fontSize="12" fill="#181934">
          R
        </text>
      </g>
      <path
        d="M157 41 104 56m6-10-6 10 11 5"
        fill="none"
        className="lh-ramp-vector"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g className="lh-ramp-labels" fontSize="16" fontFamily="Georgia,serif" fontStyle="italic">
        <text x="100" y="91">
          θ
        </text>
        <text x="125" y="40">
          a
        </text>
        <text x="223" y="24">
          M
        </text>
      </g>
    </svg>
  )
}

const options = ['(5/7) g sin θ', '(2/3) g sin θ', '(1/2) g sin θ', '(3/5) g sin θ']
function PhysicsPreview() {
  const [choice, setChoice] = useState<number | null>(null)
  const inclineState: InclineState = choice === 0 ? 'rolling' : choice !== null ? 'wrong' : 'idle'

  return (
    <>
      <div className="lh-question-label">
        <h2>
          <Atom size={20} /> Physics
        </h2>
        <span>Rotational motion</span>
      </div>
      <p>
        A uniform solid sphere rolls without slipping down a slope at angle θ. What is its
        acceleration?
      </p>
      <Incline state={inclineState} />
      <div role="group" aria-label="Select an answer" className="lh-options">
        {options.map((option, i) => (
          <button
            type="button"
            key={option}
            onClick={() => setChoice(i)}
            aria-pressed={choice === i}
            data-result={choice === null ? '' : i === 0 ? 'right' : choice === i ? 'wrong' : ''}
          >
            <span>{'ABCD'.charAt(i)}</span>
            {option}
          </button>
        ))}
      </div>
      <div className="lh-feedback" role="status">
        {choice === null ? (
          <>
            <Lightbulb size={16} /> Pick an answer to see the steps.
          </>
        ) : (
          <>
            <p>
              <strong>{choice === 0 ? 'Correct!' : 'The answer is A.'}</strong> For a solid sphere,
              I = 2MR²/5. Divide g sin θ by 1 + I/(MR²) to get (5/7) g sin θ.
            </p>
            <button type="button" onClick={() => setChoice(null)}>
              <RotateCcw size={15} />
              Try again
            </button>
          </>
        )}
      </div>
    </>
  )
}

const values = [2, 7, 11, 15]
const targets = [9, 18, 26, 10]

interface TwoSumTraceStep {
  index: number
  value: number
  need: number
  hitIndex: number | null
  entries: Array<[number, number]>
}

function buildTwoSumTrace(target: number): { result: number[]; trace: TwoSumTraceStep[] } {
  const seen = new Map<number, number>()
  const trace: TwoSumTraceStep[] = []
  for (const [index, value] of values.entries()) {
    const need = target - value
    const partner = seen.get(need)
    if (partner !== undefined) {
      trace.push({
        index,
        value,
        need,
        hitIndex: partner,
        entries: Array.from(seen.entries()),
      })
      return { result: [partner, index], trace }
    }
    seen.set(value, index)
    trace.push({
      index,
      value,
      need,
      hitIndex: null,
      entries: Array.from(seen.entries()),
    })
  }
  return { result: [], trace }
}

function CodePreview() {
  const [target, setTarget] = useState(9)
  const [result, setResult] = useState<number[] | null>(null)
  const [trace, setTrace] = useState<TwoSumTraceStep[]>([])
  const [stepIndex, setStepIndex] = useState(0)
  const timerRef = useRef<number | null>(null)

  const clearTraceTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(() => clearTraceTimer, [clearTraceTimer])

  function run() {
    clearTraceTimer()
    const { result: found, trace: nextTrace } = buildTwoSumTrace(target)
    // Keep Result [...] rendered synchronously for immediate feedback & accessibility
    setResult(found)
    setTrace(nextTrace)

    const prefersReduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

    if (prefersReduced || nextTrace.length <= 1) {
      setStepIndex(Math.max(0, nextTrace.length - 1))
      return
    }

    setStepIndex(0)
    const advance = (current: number) => {
      if (current >= nextTrace.length - 1) {
        timerRef.current = null
        return
      }
      timerRef.current = window.setTimeout(() => {
        setStepIndex(current + 1)
        advance(current + 1)
      }, 420)
    }
    advance(0)
  }

  function resetPreview(nextTarget = target) {
    clearTraceTimer()
    setTarget(nextTarget)
    setResult(null)
    setTrace([])
    setStepIndex(0)
  }

  const activeStep = trace[stepIndex] ?? null

  return (
    <>
      <div className="lh-question-label">
        <h2>
          <Code2 size={20} /> Algorithms
        </h2>
        <span>Two sum</span>
      </div>
      <p>Which two indices have values that add up to {target}?</p>
      <div className="lh-array">
        {values.map((value, index) => {
          const isMatch = Boolean(result?.includes(index))
          const isActive = activeStep?.index === index || activeStep?.hitIndex === index
          return (
            <span key={value} data-match={isMatch} data-active={isActive && !isMatch}>
              {value}
            </span>
          )
        })}
      </div>
      <pre className="lh-code">
        <code>{`const seen = new Map()
for (const [i, n] of nums.entries()) {
  if (seen.has(${target} - n))
    return [seen.get(${target} - n), i]
  seen.set(n, i)
}`}</code>
      </pre>
      {trace.length > 0 && activeStep && (
        <div className="lh-trace-panel" aria-label="seen Map step trace">
          <div className="lh-trace-steps" role="group" aria-label="Inspect trace step">
            {trace.map((step, idx) => (
              <button
                key={step.index}
                type="button"
                className="lh-trace-chip"
                aria-pressed={stepIndex === idx}
                onClick={() => {
                  clearTraceTimer()
                  setStepIndex(idx)
                }}
              >
                i={step.index}
              </button>
            ))}
          </div>
          <div className="lh-trace-detail">
            <span>
              need <strong>{activeStep.need}</strong>{' '}
              {activeStep.hitIndex !== null
                ? `✓ in seen → [${activeStep.hitIndex}, ${activeStep.index}]`
                : '→ store in seen'}
            </span>
            <div className="lh-seen-pills">
              <em>seen:</em>
              {activeStep.entries.length === 0 ? (
                <span className="lh-seen-pill">{'{}'}</span>
              ) : (
                activeStep.entries.map(([k, v]) => (
                  <span key={k} className="lh-seen-pill">
                    {k}→{v}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      <div className="lh-run">
        <label>
          Target
          <select value={target} onChange={event => resetPreview(Number(event.target.value))}>
            {targets.map(n => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <div className="lh-run-actions">
          {result !== null && (
            <button type="button" className="lh-trace-reset" onClick={() => resetPreview(target)}>
              <RotateCcw size={14} aria-hidden="true" /> Reset
            </button>
          )}
          <button type="button" className="lh-button inline-flex" onClick={run}>
            <Play size={15} /> Run example
          </button>
        </div>
      </div>
      <div className="lh-feedback" role="status">
        {result ? (
          <p>
            <strong>Result [{result.join(', ')}]</strong>{' '}
            {result.length
              ? `${values[result[0]]} + ${values[result[1]]} = ${target}.`
              : 'No matching pair.'}{' '}
            Each lookup checks earlier values. Expected time O(n), space O(n).
          </p>
        ) : (
          'Change the target or run the code to highlight the pair.'
        )}
      </div>
    </>
  )
}

export function HeroSection({
  onStartFree,
  onViewDemo,
  activeTrack = 'competitive',
  onTrackChange,
}: HeroSectionProps) {
  const [track, setTrack] = useState(activeTrack)
  const stem = track === 'competitive'
  function select(path: Track) {
    setTrack(path)
    onTrackChange?.(path)
  }
  return (
    <section className="lh-intro">
      <div className="lh-wrap lh-columns">
        <div className="lh-copy">
          <Summit />
          <div className="lh-switch" role="group" aria-label="Practice track">
            <button
              type="button"
              aria-label="Competitive STEM Track"
              aria-pressed={stem}
              onClick={() => select('competitive')}
            >
              <Atom size={18} />
              Exam prep
            </button>
            <button
              type="button"
              aria-label="Software Engineering Track"
              aria-pressed={!stem}
              onClick={() => select('engineering')}
            >
              <Code2 size={18} />
              Coding
            </button>
          </div>
          <h1>
            {stem ? 'Learn by solving' : 'Learn to code'}
            <br />
            <em>{stem ? 'real problems.' : 'step by step.'}</em>
          </h1>
          <p>
            {stem
              ? 'Try five science and maths questions with an explanation for every answer.'
              : 'Try five coding questions on algorithms, data structures and more.'}
          </p>
          <div className="lh-cta">
            <button
              type="button"
              className="lh-button inline-flex"
              onClick={() => onStartFree(track)}
            >
              Start Free Practice <ArrowRight size={19} />
            </button>
            <button type="button" className="lh-outline" onClick={onViewDemo}>
              Explore lessons <ChevronRight size={16} />
            </button>
          </div>
          <small>
            <Check size={16} />
            No sign-up required
          </small>
        </div>
        <div className="lh-sheet" key={track}>
          {stem ? <PhysicsPreview /> : <CodePreview />}
        </div>
      </div>
    </section>
  )
}
export default HeroSection
