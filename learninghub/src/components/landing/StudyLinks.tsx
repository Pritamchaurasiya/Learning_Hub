import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'

const tools = [
  {
    name: 'My Library',
    description: 'Lessons & examples',
    to: '/library',
    tone: 'lilac',
    art: (
      <g transform="rotate(-9 45 44)">
        <path d="M8 50 48 37 85 50V64L45 78 8 64Z" fill="#5140c6" />
        <path d="M12 51 45 63 81 51V61L45 74 12 63Z" fill="#faf6ff" />
        <path d="M8 50 45 63V78L8 64Z" fill="#7863e8" />
        <path d="M9 35 52 21 84 35V49L46 63 9 49Z" fill="#f19c44" />
        <path d="M13 36 46 48 80 36V46L46 59 13 47Z" fill="#fff4d1" />
        <path d="M46 48 84 35V49L46 63Z" fill="#ffc05e" />
        <path d="M6 21 47 8 83 20V34L43 49 6 35Z" fill="#5941ce" />
        <path d="M43 34 79 21V32L43 45Z" fill="#eeeaff" />
        <path d="M6 21 47 8 83 20 43 35Z" fill="#a08cff" />
        <path d="M36 16 49 12 69 19 56 24Z" fill="#e5dcff" />
        <path d="M57 33 65 30V49L61 46 57 52Z" fill="#ee707a" />
        <path d="m12 27 20 7m-20 26 19 7" stroke="#dbccff" strokeWidth="2" />
      </g>
    ),
  },
  {
    name: 'Tests A+',
    description: 'Timed practice sets',
    to: '/tests-a',
    tone: 'peach',
    art: (
      <g transform="rotate(12 45 44)">
        <rect x="38" y="6" width="18" height="15" rx="4" fill="#805142" />
        <rect x="34" y="3" width="26" height="9" rx="3" fill="#ffa654" />
        <path d="m70 26 6-6" stroke="#845048" strokeWidth="10" />
        <circle cx="47" cy="48" r="33" fill="#dc6630" />
        <circle cx="43" cy="46" r="33" fill="#ff9c56" />
        <circle cx="43" cy="46" r="26" fill="#fff9ed" />
        <path d="M43 25A21 21 0 0 1 63 53L43 46Z" fill="#ffce95" />
        <path
          d="M43 25v3m0 36v3M22 46h3m36 0h3M33 40l10 6 10-11"
          stroke="#71392e"
          strokeLinecap="round"
          strokeWidth="3"
        />
        <circle cx="43" cy="46" r="4" fill="#f1703a" />
      </g>
    ),
  },
  {
    name: 'DSA Practice',
    description: 'Coding challenges',
    to: '/problems',
    tone: 'mint',
    art: (
      <g transform="rotate(-10 45 44)">
        <rect x="10" y="19" width="73" height="56" rx="10" fill="#187a72" />
        <rect x="6" y="14" width="73" height="56" rx="10" fill="#5bceae" />
        <rect x="11" y="28" width="63" height="37" rx="6" fill="#154c53" />
        <path
          d="m31 39-8 7 8 7m24-14 8 7-8 7m-9-18-7 22"
          fill="none"
          stroke="#baffde"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M16 21h.2m7 0h.2m7 0h.2" stroke="white" strokeWidth="4" strokeLinecap="round" />
      </g>
    ),
  },
  {
    name: 'AI Tutor',
    description: 'Step-by-step help',
    to: '/ai-tutor',
    tone: 'blue',
    art: (
      <g transform="rotate(9 45 44)">
        <path
          d="M78 42c0 20-17 31-36 31L20 83l3-17C-4 48 6 14 43 14c22 0 35 12 35 28Z"
          fill="#477adb"
        />
        <path
          d="M74 39c0 20-17 30-35 30L18 79l3-17C-6 44 4 10 41 10c21 0 33 12 33 29Z"
          fill="#7daafa"
        />
        <path d="M40 18q4 17 20 20-16 4-20 22-3-18-20-22 17-3 20-20Z" fill="white" />
        <path d="M70 1q2 12 13 14-11 2-13 14-3-12-14-14Q67 13 70 1Z" fill="#ffbd48" />
      </g>
    ),
  },
]

export function StudyLinks() {
  return (
    <nav className="lh-tools lh-wrap" aria-label="Learning tools">
      {tools.map(({ name, description, to, tone, art }) => (
        <Link key={to} to={to} data-tone={tone}>
          <svg viewBox="0 0 90 90" className="lh-tool-art" aria-hidden="true">
            {art}
          </svg>
          <span>
            <strong>{name}</strong>
            {description}
          </span>
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
      ))}
    </nav>
  )
}
