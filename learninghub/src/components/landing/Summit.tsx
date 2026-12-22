// Lightweight vector scenery. The sky is transparent so it follows the theme.
export function Summit() {
  return (
    <svg
      className="lh-summit"
      viewBox="0 0 700 460"
      preserveAspectRatio="none"
      aria-hidden="true"
      fill="none"
    >
      <defs>
        <linearGradient id="lh-ridge" x2="0" y2="1">
          <stop stopColor="#8880eb" />
          <stop offset="1" stopColor="#d0c3ff" />
        </linearGradient>
        <linearGradient id="lh-hills" x2="1" y2=".1">
          <stop stopColor="#9893f3" />
          <stop offset="1" stopColor="#5552ce" />
        </linearGradient>
        <linearGradient id="lh-sun" x2="0" y2="1">
          <stop stopColor="#ffbb6d" />
          <stop offset="1" stopColor="#fff2bb" />
        </linearGradient>
        <path
          id="lh-fir"
          d="M0 0 -6 19 -3 17 -10 33 -5 30 -14 49 -2 46 -2 54 2 54 2 46 14 49 5 30 10 33 3 17 6 19Z"
        />
      </defs>
      <g className="lh-clouds" fill="white" opacity=".65">
        <path d="M395 160h140c-3-10-14-14-27-12-9-19-41-26-55 0-14-7-24-5-30 6-13-1-23 0-28 6Z" />
        <path d="M592 207h134v-24q-24-18-44 10-20-8-29 8-40-2-61 6Z" />
        <path d="M331 308h116q-7-9-24-7c-10-26-40-24-50-1q-23-3-42 8Z" />
      </g>
      <g className="lh-sun">
        <circle cx="561" cy="288" r="94" fill="#ffdeb6" opacity=".25" />
        <circle cx="561" cy="288" r="77" fill="#ffd292" opacity=".28" />
        <circle cx="561" cy="288" r="60" fill="url(#lh-sun)" />
      </g>
      <path
        d="M0 443 174 431 309 371 329 377 441 313 480 336 543 283 568 298 670 237 700 241V460H0Z"
        fill="#c1b4f7"
      />
      <path d="M293 408 396 362 441 313 480 336 538 287 425 374Z" fill="#eee5ff" opacity=".73" />
      <path d="m700 194-36 30-14 2-36 43-23 9-39 48-26 7-55 53-128 74h357Z" fill="url(#lh-ridge)" />
      <path
        d="m700 194-36 30-14 2-36 43-23 9-39 48 43-30 10 2 43-45-15 37 38-36 7-23Z"
        fill="#f6efff"
      />
      <path d="m670 254-24 51-26 12-39 43 51-25 35-9 33-39v-75Z" fill="#706ada" />
      <path
        d="M0 420Q64 402 161 424T350 406L473 345 500 357 549 339 664 410 700 407V460H0Z"
        fill="url(#lh-ridge)"
      />
      <path
        d="M0 420Q73 416 154 445T377 437C493 425 500 377 564 364S650 320 700 309V460H0Z"
        fill="url(#lh-hills)"
      />
      <g fill="#5953c7">
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map(i => (
          <use
            key={i}
            href="#lh-fir"
            transform={`translate(${503 + i * 12} ${380 - i * 4 - (i % 4) * 4}) scale(${0.35 + (i % 3) * 0.11})`}
          />
        ))}
      </g>
      <path d="M255 460Q358 425 485 433C560 432 642 356 700 351V460Z" fill="#423eac" />
      <g fill="#333189">
        <path d="M425 460Q476 440 536 439T700 394V460Z" />
        {[
          [523, 416, 0.67],
          [544, 400, 1],
          [570, 408, 0.7],
          [600, 363, 1.4],
          [621, 382, 1],
          [635, 359, 1.25],
          [662, 316, 2],
          [693, 330, 1.8],
        ].map(([x, y, s]) => (
          <use key={x} href="#lh-fir" transform={`translate(${x} ${y}) scale(${s})`} />
        ))}
      </g>
      <g stroke="#6055cc" strokeWidth="2" strokeLinecap="round">
        <path d="M470 222q5-3 11 2 2-7 9-8m-46 29q4-2 8 2 2-5 7-6m41-47q5-1 8 3 3-6 7-5" />
        <path
          className="lh-trail"
          d="M390 405C576 361 653 109 563 149C488 182 567 241 622 97"
          strokeDasharray="5 7"
        />
      </g>
      <g className="lh-plane" strokeLinejoin="round">
        <path d="m541 66 120-38-42 78-24-27-15 17-5-21Z" fill="#584fe1" />
        <path d="m541 66 120-38-86 47Z" fill="#fff" />
        <path d="m580 96 8-24 73-44-66 51Z" fill="#332a9e" />
        <path d="m588 72 73-44-42 78Z" fill="#fafaff" />
        <path d="m575 75 86-47-73 44-8 24Z" fill="#b1abfc" />
      </g>
    </svg>
  )
}
