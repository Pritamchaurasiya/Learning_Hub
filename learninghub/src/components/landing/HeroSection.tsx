import { useState } from 'react'
import { ArrowRight, Atom, BookOpen, Check, Code2, Play, RotateCcw } from 'lucide-react'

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
        <Atom size={18} />
        Physics <span>·</span> Rotational motion
      </div>
      <p>
        A uniform solid sphere of mass M and radius R rolls without slipping down a slope at angle
        θ. What is its acceleration?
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
          'Select an answer to see the explanation.'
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
function CodePreview() {
  const [result, setResult] = useState<number[] | null>(null)
  const run = () => {
    const seen = new Map<number, number>()
    for (const [index, value] of values.entries()) {
      const partner = seen.get(9 - value)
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
        <Code2 size={18} />
        Algorithms <span>·</span> Two sum
      </div>
      <p>Find the two indices whose values add up to 9. Can you do it in one pass?</p>
      <div className="lh-array">
        {values.map((value, index) => (
          <span key={value} data-match={result?.includes(index)}>
            {value}
          </span>
        ))}
      </div>
      <pre className="lh-code">
        <code>
          {
            'const seen = new Map()\nfor (const [i, n] of nums.entries()) {\n  if (seen.has(9 - n))\n    return [seen.get(9 - n), i]\n  seen.set(n, i)\n}'
          }
        </code>
      </pre>
      <button type="button" className="lh-button inline-flex" onClick={run}>
        <Play size={15} />
        Run example
      </button>
      <div className="lh-feedback" role="status">
        {result ? (
          <>
            <strong>Result [{result.join(', ')}]</strong>
            <p>2 + 7 = 9. Each lookup checks earlier values. Expected time O(n), space O(n).</p>
          </>
        ) : (
          'Run the code to highlight the pair.'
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
            <em>
              {stem ? 'real problems.' : 'one step at a time.'}
              <svg aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 350 17">
                <path
                  d="M4 14Q145 -4 345 10"
                  fill="none"
                  stroke="#ffbf36"
                  strokeLinecap="round"
                  strokeWidth="6"
                />
              </svg>
            </em>
          </h1>
          <p>
            {stem
              ? 'Try five questions in physics, chemistry, biology and maths. Check each answer and see how to solve it.'
              : 'Work through five short programming questions. Trace each algorithm and review the steps behind your answer.'}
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
              <BookOpen size={18} />
              My Library
            </button>
          </div>
          <small>
            <Check size={16} />
            No sign-up needed for practice
          </small>
        </div>
        <div className="lh-sheet-wrap">
          <div className="lh-sheet" key={track}>
            {stem ? <PhysicsPreview /> : <CodePreview />}
          </div>
        </div>
      </div>
    </section>
  )
}
export default HeroSection
