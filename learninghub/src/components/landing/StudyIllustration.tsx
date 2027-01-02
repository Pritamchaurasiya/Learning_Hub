import { memo } from 'react'

export const StudyIllustration = memo(function StudyIllustration() {
  return (
    <svg
      aria-hidden="true"
      className="lh-art"
      viewBox="0 0 400 350"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id="owl-coat" x2=".25" y2="1">
          <stop stopColor="#8787ff" />
          <stop offset="1" stopColor="#5550cf" />
        </linearGradient>
        <linearGradient id="owl-page">
          <stop stopColor="#fffefa" />
          <stop offset=".8" stopColor="#fff6db" />
          <stop offset="1" stopColor="#ffdd96" />
        </linearGradient>
      </defs>
      <g className="lh-sky">
        <circle cx="200" cy="171" r="161" fill="#a5a7ff" fillOpacity=".12" />
        <circle cx="200" cy="171" r="139" fill="#addbff" fillOpacity=".15" />
        <path
          d="M21 174C-4 114 106 109 74 78S40 114 104 101M299 194q85 26 85-39"
          stroke="#c7d9ff"
          strokeDasharray="4 7"
          strokeWidth="2"
        />
        <path d="M318 68q12-18 47-28l-35 35-5 17Z" fill="#badbff" />
        <path d="m302 60 63-20-45 30Z" fill="#fff" />
        <path d="m325 92 14-14-8-4Z" fill="#8cadff" />
        <path d="m330 74 35-34-12 44Z" fill="#eef9ff" />
        <g fill="#ffdd7b" className="lh-stars">
          <path d="M65 18q2 18 17 19-15 2-17 20-2-18-17-20 15-1 17-19ZM350 113q2 18 17 19-15 2-17 20-2-18-17-20 15-1 17-19ZM39 226q1 12 12 14-11 1-12 14-1-13-12-14 11-2 12-14Z" />
          <circle cx="19" cy="95" r="4" />
          <circle cx="374" cy="240" r="4" />
        </g>
        <path
          d="M10 200h16m-8-8v16M304 17h12m-6-6v12M368 294h16m-8-8v16"
          stroke="#87ebdd"
          strokeWidth="4"
        />
        <ellipse cx="200" cy="321" rx="167" ry="14" fill="#11114c" opacity=".32" />
        <rect x="64" y="279" width="282" height="43" rx="12" fill="#ffbd46" />
        <path d="M83 286h263v28H83q-17-14 0-28Z" fill="#fff0cf" />
        <path d="M107 298h207m-193 8h138" stroke="#edcca7" strokeWidth="3" />
        <path d="M277 298h22v33l-11-8-11 8Z" fill="#f56a63" />
        <g transform="rotate(-3 200 265)">
          <rect x="49" y="244" width="281" height="40" rx="12" fill="#32bfb6" />
          <path d="M49 251h252q18 13 0 26H49Z" fill="#e4fffc" />
          <path d="M71 262h210m-192 7h116" stroke="#a4dcdf" strokeWidth="3" />
        </g>
      </g>
      <g className="lh-owl">
        <path
          d="M101 95Q83 60 97 30q26 24 56 18 47-16 94 0 30 6 56-18 14 30-4 65 19 123-31 140H132Q82 218 101 95Z"
          fill="url(#owl-coat)"
          stroke="#27226e"
          strokeWidth="6"
        />
        <path
          d="M108 52q11 7 25 9l-25 20q-3-17 0-29Zm184 0q-11 7-25 9l25 20q3-17 0-29Z"
          fill="#b7bdff"
        />
        <path d="M181 53l7 7m5-9 7 7 7-7m5 9 7-7" stroke="#cdceff" strokeWidth="5" />
        <path d="M132 209q68 29 136 0" stroke="#231d68" strokeWidth="51" />
        <path d="M124 184q76 31 152 0" stroke="#47d8c8" strokeWidth="30" />
        <path d="M130 188q70 28 140 0" stroke="#18a5ac" strokeWidth="8" />
        <path
          d="M200 87c-44-52-105-16-92 43 6 28 41 51 92 56 51-5 86-28 92-56 13-59-48-95-92-43Z"
          fill="#fff7e1"
        />
        <path d="M187 139q13-9 26 0l-13 18Z" fill="#ffac27" stroke="#df7824" strokeWidth="2" />
        <path d="M190 112q10-6 20 0M90 110h21m178 0h21" stroke="#262259" strokeWidth="7" />
        {[153, 247].map(cx => (
          <g key={cx} transform={`translate(${cx} 114)`}>
            <circle r="41" stroke="#262259" strokeWidth="6" fill="#fff" />
            <g className="lh-owl-eyes">
              <ellipse rx="20" ry="23" fill="#242154" />
              <circle r="7" cx="-6" cy="-9" fill="#fff" />
              <circle r="3" cx="8" cy="5" fill="#aaaaff" />
            </g>
            <path className="lh-owl-lids" d="M-17 1q17 17 34 0" stroke="#242154" strokeWidth="6" />
            <ellipse cy="51" rx="12" ry="5" fill="#ffaba2" />
          </g>
        ))}
        <path
          d="M74 182q70-6 126 26 56-32 126-26l-19 74q-52-6-107 19-55-25-107-19Z"
          fill="#ed6558"
          stroke="#322562"
          strokeWidth="6"
        />
        {[1, -1].map(side => (
          <g key={side} transform={side === 1 ? undefined : 'translate(400) scale(-1 1)'}>
            <path d="M88 179q57-4 112 28v57q-37-22-94-21Z" fill="#ffe3b2" />
            <path d="M94 165q55 0 106 42v49q-40-29-87-23Z" fill="url(#owl-page)" />
            <path d="M130 187q24 4 48 20m-40-4q24 8 40 18" stroke="#e8bb84" strokeWidth="4" />
            <path
              d="M97 174c-34 3-44 58-13 68 14 5 38-15 39-36q-1-10-13-8 1-13-13-11 4-9 0-13Z"
              fill="#7e80f8"
              stroke="#29256f"
              strokeWidth="5"
            />
            <path d="M110 199q-3 8-10 13m-2-26-9 11" stroke="#5050cd" strokeWidth="4" />
          </g>
        ))}
      </g>
    </svg>
  )
})
