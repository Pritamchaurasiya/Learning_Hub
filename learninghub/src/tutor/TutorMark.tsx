export function TutorMark() {
  return (
    <svg className="tutor-mark" aria-hidden="true" viewBox="0 0 188 122" fill="none">
      <defs>
        <radialGradient id="pearl" cx=".38" cy=".22" r=".8">
          <stop stopColor="#fff" />
          <stop offset=".5" stopColor="#eeecff" />
          <stop offset=".85" stopColor="#b1a9ff" />
          <stop offset="1" stopColor="#7762e4" />
        </radialGradient>
        <linearGradient id="book" x2=".3" y2="1">
          <stop stopColor="#9284ff" />
          <stop offset="1" stopColor="#4831ac" />
        </linearGradient>
        <linearGradient id="visor" x2=".85" y2=".9">
          <stop stopColor="#51487d" />
          <stop offset="1" stopColor="#161433" />
        </linearGradient>
      </defs>
      <ellipse cx="95" cy="115" rx="48" ry="4" fill="#7261c9" opacity=".12" />
      <g className="float">
        <path d="M95 23Q97 6 109 9" stroke="#7761d8" strokeWidth="3.5" />
        <circle cx="111" cy="8" r="5" fill="#ffad35" stroke="#c77816" strokeWidth="1" />
        <g transform="rotate(-5 93 52)">
          <rect x="44" y="42" width="99" height="26" rx="12" fill="url(#book)" />
          <rect
            x="51"
            y="17"
            width="85"
            height="65"
            rx="31"
            fill="url(#pearl)"
            stroke="#958ae2"
            strokeWidth="1.25"
          />
          <rect
            x="60"
            y="29"
            width="67"
            height="42"
            rx="20"
            fill="url(#visor)"
            stroke="white"
            strokeWidth="2"
          />
          <g fill="#91f4ff">
            <rect x="76" y="40" width="7" height="13" rx="3.5" />
            <rect x="104" y="40" width="7" height="13" rx="3.5" />
          </g>
          <path d="M89 56q5 6 10 0" stroke="white" strokeWidth="2.7" strokeLinecap="round" />
        </g>
        <path
          d="M93 83Q76 71 43 72l11 31q27 1 39 10 14-9 40-10l11-31q-30-2-51 11Z"
          stroke="#4936a4"
          strokeWidth="2"
          fill="url(#book)"
        />
        <path
          d="M51 70q28-3 42 10 14-13 42-10l-7 25q-24 1-35 11-12-10-35-11Z"
          fill="#fff"
          stroke="#a69aee"
          strokeWidth="2"
        />
        <path
          d="M61 78l22 5m-20 3 20 4m42-12-22 5m20 3-20 4m-10-9v24"
          stroke="#b2a7f2"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <g fill="url(#pearl)" stroke="#8679d5">
          <ellipse cx="50" cy="88" rx="8" ry="12" transform="rotate(-26 50 88)" />
          <ellipse cx="137" cy="88" rx="8" ry="12" transform="rotate(26 137 88)" />
        </g>
      </g>
      <path
        d="M28 29q2 12 12 13-10 1-12 12-1-10-12-12 10-2 12-13m128 24q2 8 9 10-7 1-9 9-1-8-9-9 8-2 9-10"
        fill="#ffbb3e"
      />
      <path
        d="m148 24 5-8m1 14 10-3M27 75l6 4"
        stroke="#8973e9"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  )
}
