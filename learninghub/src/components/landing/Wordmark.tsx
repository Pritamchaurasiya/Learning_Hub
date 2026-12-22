import { Link } from 'react-router-dom'

export function LearningHubIcon() {
  return (
    <svg width="38" height="38" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="#4944DE" />
      <path d="M7 12.5 18.4 17v14L7 26.5zM33 12.5 21.6 17v14L33 26.5z" fill="white" />
      <path d="M20 13 9 8.6v3L20 16l11-4.4v-3z" fill="#FFCE63" />
    </svg>
  )
}

export function WordmarkContent() {
  return (
    <>
      <LearningHubIcon />
      <span>
        Learning<span>Hub</span>
      </span>
    </>
  )
}

export function Wordmark({ to = '/' }: { to?: string }) {
  return (
    <Link className="lh-logo" to={to} aria-label="LearningHub Home">
      <WordmarkContent />
    </Link>
  )
}
