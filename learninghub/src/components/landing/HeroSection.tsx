import { Summit } from './Summit'
import { useState } from 'react'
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

function Incline() {
  return (
    <svg viewBox="0 0 352 112" className="lh-ramp" aria-hidden="true">
      <defs>
        <radialGradient id="ball" cx=".32" cy=".2" r=".78">
          <stop stopColor="#fff4ad" />
          <stop offset=".54" stopColor="#ffce58" />
          <stop offset="1" stopColor="#ef982d" />
        </radialGradient>
        <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 8 8 0" stroke="#c4c5ff" />
        </pattern>
      </defs>
      <path
        d="M40 94 303 19v75Z"
        fill="url(#hatch)"
        stroke="#9895e6"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
      <path d="M91 94a52 52 0 0 0-2-14" stroke="#4542cc" fill="none" strokeWidth="2" />
      <path d="M40 94 303 19" stroke="#373593" strokeWidth="3" strokeLinecap="round" />
      <g className="lh-ball">
        <circle cx="193" cy="26" r="23" fill="url(#ball)" stroke="#df8618" strokeWidth="1.4" />
        <path d="M193 26h23" stroke="#573e21" strokeWidth="1.5" />
        <circle cx="193" cy="26" r="2" fill="#573e21" />
        <text x="199" y="21" fontSize="12">
          R
        </text>
      </g>
      <path
        d="M157 41 104 56m6-10-6 10 11 5"
        fill="none"
        stroke="#4944de"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g fill="#29276f" fontSize="16" fontFamily="Georgia,serif" fontStyle="italic">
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
      <Incline />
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

function CodePreview() {
  const [target, setTarget] = useState(9)
  const [result, setResult] = useState<number[] | null>(null)

  function run() {
    const seen = new Map<number, number>()
    for (const [index, value] of values.entries()) {
      const partner = seen.get(target - value)
      if (partner !== undefined) {
        setResult([partner, index])
        return
      }
      seen.set(value, index)
    }
    setResult([])
  }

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
        {values.map((value, index) => (
          <span key={value} data-match={result?.includes(index)}>
            {value}
          </span>
        ))}
      </div>
      <pre className="lh-code">
        <code>{`const seen = new Map()
for (const [i, n] of nums.entries()) {
  if (seen.has(${target} - n))
    return [seen.get(${target} - n), i]
  seen.set(n, i)
}`}</code>
      </pre>
      <div className="lh-run">
        <label>
          Target
          <select
            value={target}
            onChange={event => {
              setTarget(Number(event.target.value))
              setResult(null)
            }}
          >
            {targets.map(n => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button type="button" className="lh-button inline-flex" onClick={run}>
          <Play size={15} /> Run example
        </button>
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
