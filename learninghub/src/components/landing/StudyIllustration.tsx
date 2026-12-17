export function StudyIllustration() {
  return (
    <svg
      aria-hidden="true"
      className="lh-art"
      viewBox="0 0 400 300"
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <linearGradient id="notebook" x2="0.7" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#dcdfff" />
        </linearGradient>
        <linearGradient id="spine">
          <stop stopColor="#c1bdff" />
          <stop offset=".5" stopColor="#fff" />
          <stop offset="1" stopColor="#bebeff" />
        </linearGradient>
      </defs>
      <ellipse cx="196" cy="244" rx="158" ry="22" fill="#25228c" opacity=".3" />
      <g transform="rotate(-7 177 190)">
        <rect x="66" y="179" width="242" height="61" rx="16" fill="#ffb628" />
        <path d="M88 189h220v40H88q-24-18 0-40Z" fill="#fff4da" />
        <path d="M110 201h195m-178 13h178" stroke="#edd597" strokeWidth="3" />
        <path d="m256 211 20-1v47l-10-9-10 9Z" fill="#ec635c" />
      </g>
      <g transform="rotate(4 204 160)">
        <rect x="90" y="144" width="235" height="49" rx="12" fill="#55d1be" />
        <path d="M90 153h215q22 14 0 30H90Z" fill="#e4fffc" />
        <path d="M90 163h198m-195 9h172" stroke="#9ddad2" strokeWidth="2" />
      </g>
      <g className="lh-page">
        <path
          d="M45 73q86-9 150 36 57-52 151-37l-12 90q-76-12-139 30-61-37-135-25Z"
          fill="#292481"
          stroke="#292481"
          strokeWidth="9"
        />
        <path
          d="M46 68q87-19 149 33 71-53 150-33l-15 87q-82-12-135 28-64-38-134-24Z"
          fill="url(#spine)"
        />
        <path d="M57 52q73-18 138 46v83q-55-54-124-36Z" fill="url(#notebook)" />
        <path d="M195 98q66-63 141-47l-17 92q-67-14-124 38Z" fill="url(#notebook)" />
        <path
          d="M84 78q40-5 89 28m-87-9q39-5 86 28m-83-9q30-3 58 14"
          stroke="#a1abdc"
          strokeWidth="5"
        />
        <path d="m223 140 28-44 16 12 35-39" stroke="#5953ec" strokeWidth="5" />
        <circle cx="251" cy="96" r="6" fill="#f6a309" />
        <circle cx="302" cy="69" r="6" fill="#f6a309" />
      </g>
      <g transform="rotate(34 330 125)">
        <rect x="319" y="17" width="23" height="137" rx="4" fill="#ffcb45" />
        <path d="M319 150h23l-11 28Z" fill="#ffe6bf" />
        <path d="m326 166 5 12 4-12Z" fill="#272449" />
        <path d="M335 52v93" stroke="#e88b22" strokeWidth="6" />
        <path d="M319 36h23v12h-23Z" fill="#d8e7ff" />
        <path d="M319 36V24q0-9 12-9t11 9v12Z" fill="#ff817d" />
      </g>
      <path
        d="M47 32v19m-9-10h18m301 145v28m-14-14h28M146 18v18m-9-9h18"
        stroke="#ffdc74"
        strokeWidth="5"
      />
      <path
        d="M36 118q-30 27-4 52t-6 45M237 49q35-53 67-23"
        stroke="white"
        strokeWidth="2"
        strokeDasharray="5 8"
      />
    </svg>
  )
}
