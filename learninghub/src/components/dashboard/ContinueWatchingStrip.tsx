import { useState, useCallback, useEffect } from 'react'
import { Play, X, Clock } from 'lucide-react'
import {
  readSavedVideoResumes,
  removeSavedVideoResume,
  formatResumeTime,
  type StoredVideoResume,
} from '../../utils/videoResumeStore'
import { useViewTransitionNavigate } from '../../hooks/useViewTransitionNavigate'

/**
 * Displays up to 3 real in-progress video lessons persisted locally by `<VideoPlayer />`.
 * Renders nothing when no resumable videos exist in `localStorage`.
 */
export function ContinueWatchingStrip() {
  const navigate = useViewTransitionNavigate()
  const [items, setItems] = useState<StoredVideoResume[]>(() => readSavedVideoResumes(3))

  useEffect(() => {
    const sync = () => setItems(readSavedVideoResumes(3))
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  const handleDismiss = useCallback((key: string) => {
    removeSavedVideoResume(key)
    setItems(prev => prev.filter(item => item.key !== key))
  }, [])

  if (items.length === 0) return null

  return (
    <section
      aria-labelledby="continue-watching-heading"
      className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900/75 p-4 shadow-sm space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="continue-watching-heading"
          className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2"
        >
          <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          <span>Continue watching</span>
        </h2>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Saved on this device
        </span>
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.map(item => {
          const pct =
            item.duration > 0 ? Math.min(100, Math.max(2, (item.time / item.duration) * 100)) : 0
          return (
            <li
              key={item.key}
              className="group relative flex flex-col gap-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/60 p-3 transition-colors hover:border-indigo-400 dark:hover:border-indigo-500"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => navigate(item.route)}
                  className="flex min-w-0 flex-1 items-start gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg"
                >
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm transition-transform group-hover:scale-105">
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                      Resume at {formatResumeTime(item.time)}
                      {item.duration > 0 ? ` / ${formatResumeTime(item.duration)}` : ''}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDismiss(item.key)}
                  aria-label={`Remove ${item.title} from continue watching`}
                  className="inline-flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              {pct > 0 && (
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                  role="progressbar"
                  aria-label={`${item.title} progress`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(pct)}
                >
                  <div
                    className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400 transition-[width] duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
