import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Loader2 } from 'lucide-react'
import { fetchApi } from '../utils/api'
import type { GoogleConfig } from '../services/firebaseGoogle'
import type { User } from '../types/user'

type Login = { user: User } | { mfaRequired: true; mfaSessionToken: string }
type Props = {
  disabled?: boolean
  isLinked?: boolean
  onBusy?: (busy: boolean) => void
  onLinked?: () => void
  onLogin?: (login: Login) => void
}

function getGoogleErrorMessage(error: unknown) {
  const code = (error as { code?: string })?.code
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return ''
  if (code === 'auth/popup-blocked') return 'Allow pop-ups for LearningHub, then try Google again.'
  if (code === 'auth/network-request-failed') return 'Check your connection and try again.'
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not yet authorized in Firebase Auth settings.'
  }
  if (code?.startsWith('auth/')) {
    return 'Google sign-in is unavailable. You can still use email and password.'
  }
  return error instanceof Error ? error.message : 'Could not connect to Google. Please try again.'
}

export function GoogleSignIn({ disabled, isLinked = false, onBusy, onLinked, onLogin }: Props) {
  const [popup, setPopup] = useState<(() => Promise<string>) | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [linked, setLinked] = useState(isLinked)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    setLinked(isLinked)
  }, [isLinked])

  useEffect(() => {
    if (linked && !onLogin) {
      setPopup(null)
      return
    }
    let active = true
    void Promise.resolve(
      fetchApi<{ data: { config: GoogleConfig | null } }>('/auth/firebase/config')
    )
      .then(async response => {
        const config = response?.data?.config
        if (!config || !active) return
        const { googlePopup } = await import('../services/firebaseGoogle')
        if (active) {
          const signIn = googlePopup(config)
          setPopup(() => signIn)
        }
      })
      .catch(() => {
        /* Password sign-in remains available if Google cannot load. */
      })
    return () => {
      active = false
    }
  }, [linked, onLogin])

  if (linked && !onLogin) {
    return (
      <p role="status" className="p-4 font-semibold text-emerald-700 dark:text-emerald-300">
        Google is connected to this account.
      </p>
    )
  }
  if (!popup) return null

  async function connect() {
    if (!popup || busy || disabled) return
    setBusy(true)
    onBusy?.(true)
    setError('')
    try {
      const idToken = await popup()
      const request = { method: 'POST', body: JSON.stringify({ idToken }) }
      if (onLogin) {
        const result = await fetchApi<{ data: Login }>('/auth/firebase/google', request)
        if (mountedRef.current) onLogin(result.data)
      } else {
        const result = await fetchApi<{ data: { linked: boolean } }>('/auth/firebase/link', request)
        if (!result.data?.linked) throw new Error('Could not connect this account.')
        if (mountedRef.current) {
          setLinked(true)
          onLinked?.()
        }
      }
    } catch (err) {
      if (mountedRef.current) setError(getGoogleErrorMessage(err))
    } finally {
      if (mountedRef.current) {
        setBusy(false)
        onBusy?.(false)
      }
    }
  }

  return (
    <div className="relative z-10 space-y-3 mb-3">
      <motion.button
        type="button"
        onClick={() => void connect()}
        disabled={busy || disabled}
        aria-busy={busy}
        whileHover={{ y: -1, scale: 1.008 }}
        whileTap={{ scale: 0.985 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        className="flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm font-semibold text-slate-900 dark:text-white shadow-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="h-5 w-5 animate-spin text-indigo-500" aria-hidden="true" />
        ) : (
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09Z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.05-3.71 1.05-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.12-1.43.34-2.1V7.06H2.15A11 11 0 0 0 1 12c0 1.78.43 3.45 1.15 4.94l3.69-2.84Z"
            />
            <path
              fill="#EA4335"
              d="M12 5.37c1.62 0 3.07.56 4.21 1.65l3.15-3.15A10.57 10.57 0 0 0 12 1a11 11 0 0 0-9.85 6.06L5.84 9.9C6.71 7.3 9.14 5.37 12 5.37Z"
            />
          </svg>
        )}
        <span>
          {busy ? 'Connecting…' : onLogin ? 'Continue with Google' : 'Connect Google account'}
        </span>
      </motion.button>
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-sm text-rose-700 dark:text-rose-300"
        >
          {error}
        </p>
      )}
      {onLogin && (
        <div className="flex items-center gap-3 pt-1 pb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
          <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
          <span>or continue with email</span>
          <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
        </div>
      )}
    </div>
  )
}
