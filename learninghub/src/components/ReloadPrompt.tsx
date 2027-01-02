import { useEffect, useRef } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Download, X } from 'lucide-react'
import { m, AnimatePresence } from 'framer-motion'

export default function ReloadPrompt() {
  const intervalRef = useRef<number | null>(null)
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered(r: ServiceWorkerRegistration | undefined) {
      if (intervalRef.current) window.clearInterval(intervalRef.current)
      // Automatically check for updates every hour
      if (r) {
        intervalRef.current = window.setInterval(
          () => {
            void r.update()
          },
          60 * 60 * 1000
        )
      }
    },
    onRegisterError(error: unknown) {
      console.error('SW registration error', error)
    },
  })

  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
  }, [])

  const close = () => {
    setOfflineReady(false)
    setNeedRefresh(false)
  }

  return (
    <AnimatePresence>
      {offlineReady && !needRefresh && (
        <span role="status" className="sr-only">
          LearningHub app files saved for offline use.
        </span>
      )}
      {needRefresh && (
        <m.div
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.96 }}
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(84px+env(safe-area-inset-bottom,0px))] lg:bottom-6 right-4 lg:right-6 z-[100] max-w-sm w-[calc(100%-2rem)] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 p-5 flex flex-col gap-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-300 flex items-center justify-center shrink-0">
                <Download className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-white">
                  New version available
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  Finish your current work before refreshing.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={close}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              aria-label="Close update notification"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex gap-3 mt-1">
            {needRefresh && (
              <button
                type="button"
                className="flex-1 min-h-[44px] bg-primary-600 hover:bg-primary-700 text-white font-semibold py-2 px-4 rounded-xl transition-colors text-sm"
                onClick={() => updateServiceWorker(true)}
              >
                Update Now
              </button>
            )}
            <button
              type="button"
              className="flex-1 min-h-[44px] bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-semibold py-2 px-4 rounded-xl transition-colors text-sm"
              onClick={close}
            >
              Later
            </button>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  )
}
