import { useEffect, useState } from 'react'

// Give slow first loads some context without issuing a second request.
export function StudyLoading({ label, paused = false }: { label: string; paused?: boolean }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    if (paused) return
    const timer = window.setTimeout(() => setSlow(true), 6000)
    return () => window.clearTimeout(timer)
  }, [label, paused])
  return (
    <p role="status" className="py-4 text-sm text-slate-700 dark:text-slate-200">
      {paused ? 'You’re offline. This page will load when you reconnect.' : label}
      {slow && !paused && (
        <span className="mt-1 block text-slate-600 dark:text-slate-300">
          Still connecting. The first request can take a minute. You can leave this page open.
        </span>
      )}
    </p>
  )
}
