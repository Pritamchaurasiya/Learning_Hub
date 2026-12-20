import { useState } from 'react'

const round = (n: number) => Number(n.toFixed(2))
export default function GraphLab({ ask }: { ask: (prompt: string) => void }) {
  const [values, set] = useState([1, 0, -2, 1])
  const [a, b, c, x] = values
  const y = (t: number) => a * t * t + b * t + c
  const slope = 2 * a * x + b
  const maxY = Math.max(5, Math.ceil((Math.abs(y(x)) + 2) / 5) * 5)
  const screen = (v: number) => 150 - v * (138 / maxY)
  const pt = (t: number, v: number) => `${200 + 38 * t},${screen(v)}`
  const path = Array.from({ length: 201 }, (_, i) => {
    const t = i / 20 - 5
    return pt(t, y(t))
  }).join(' ')
  const eq = `${a}x² ${b >= 0 ? '+' : '−'} ${Math.abs(b)}x ${c >= 0 ? '+' : '−'} ${Math.abs(c)}`
  return (
    <div className="lab">
      <h3>y = {eq}</h3>
      <svg
        viewBox="0 0 400 300"
        role="img"
        aria-label={`Graph of ${eq}, slope ${slope} at x = ${x}`}
      >
        <defs>
          <pattern
            id="squares"
            width="38"
            height="27.6"
            x="10"
            y="12"
            patternUnits="userSpaceOnUse"
          >
            <path d="M38 0H0V27.6" fill="none" stroke="#dddfee" />
          </pattern>
        </defs>
        <rect width="400" height="300" rx="10" fill="url(#squares)" />
        <path d="M10 150H390M200 12V288" stroke="#9394ae" />
        <g fontSize="12" fill="#45425e">
          <text x="12" y="165">
            −5
          </text>
          <text x="382" y="165">
            5
          </text>
          <text x="207" y="19">
            {maxY}
          </text>
          <text x="207" y="289">
            −{maxY}
          </text>
        </g>
        <polyline points={path} stroke="#553bc5" strokeWidth="3" fill="none" />
        <polyline
          points={`${pt(-5, y(x) + slope * (-5 - x))} ${pt(5, y(x) + slope * (5 - x))}`}
          stroke="#b24d12"
          strokeDasharray="6 4"
          strokeWidth="2"
          fill="none"
        />
        <circle
          cx={200 + 38 * x}
          cy={screen(y(x))}
          r="6"
          fill="#c14f11"
          stroke="white"
          strokeWidth="2"
        />
      </svg>
      <p aria-live="polite">
        At x = {x}, y = {round(y(x))}. Tangent slope = {round(slope)}.
      </p>
      {['Curvature a', 'Linear term b', 'Intercept c', 'Point x'].map((label, i) => (
        <label key={label}>
          {label}
          <input
            type="range"
            min={-3}
            max={3}
            step={0.25}
            value={values[i]}
            onChange={e => set(values.map((n, k) => (i === k ? Number(e.target.value) : n)))}
          />
          <output>{values[i]}</output>
        </label>
      ))}
      <div className="actions">
        <button onClick={() => set([1, 0, -2, 1])}>Reset</button>
        <button
          className="primary"
          onClick={() =>
            ask(
              `Help me find the derivative and explain the tangent slope of y = ${eq} at x = ${x}.`
            )
          }
        >
          Ask about this graph
        </button>
      </div>
    </div>
  )
}
