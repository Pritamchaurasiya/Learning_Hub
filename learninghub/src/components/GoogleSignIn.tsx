import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Loader2, ExternalLink } from 'lucide-react'
import { fetchApi } from '../utils/api'
import type { FirebaseProviderId, GoogleConfig } from '../services/firebaseGoogle'
import type { User } from '../types/user'

type Login = { user: User } | { mfaRequired: true; mfaSessionToken: string }
type Props = {
  disabled?: boolean
  isLinked?: boolean
  onBusy?: (busy: boolean) => void
  onLinked?: () => void
  onLogin?: (login: Login) => void
}

const DEFAULT_PROVIDERS: readonly FirebaseProviderId[] = ['google.com']

function getProviderLabel(provider: FirebaseProviderId): string {
  switch (provider) {
    case 'github.com':
      return 'GitHub'
    case 'microsoft.com':
      return 'Microsoft'
    default:
      return 'Google'
  }
}

function isPopupUnavailableError(error: unknown): boolean {
  const code = (error as { code?: string })?.code
  return (
    code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment'
  )
}

function getSocialErrorMessage(error: unknown, provider: FirebaseProviderId) {
  const label = getProviderLabel(provider)
  const code = (error as { code?: string })?.code
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return ''
  if (code === 'auth/popup-blocked') {
    return `Pop-up blocked by your browser. Allow pop-ups or continue with ${label} via redirect below.`
  }
  if (code === 'auth/operation-not-supported-in-this-environment') {
    return `This browser does not support pop-up sign-in. Continue with ${label} via redirect below.`
  }
  if (code === 'auth/network-request-failed') return 'Check your connection and try again.'
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not yet authorized in Firebase Auth settings.'
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists with this email using a different sign-in method. Sign in with your original method first.'
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many sign-in attempts right now. Please wait a moment and try again.'
  }
  if (code === 'auth/operation-not-allowed') {
    return `${label} sign-in is not enabled yet. Try another sign-in option or email and password.`
  }
  if (code?.startsWith('auth/')) {
    return `${label} sign-in is unavailable. You can still use email and password.`
  }
  return error instanceof Error ? error.message : `Could not connect to ${label}. Please try again.`
}

function ProviderIcon({ provider }: { provider: FirebaseProviderId }) {
  if (provider === 'github.com') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
        <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.18-3.37-1.18a2.65 2.65 0 0 0-1.11-1.46c-.91-.62.07-.61.07-.61a2.1 2.1 0 0 1 1.53 1.03 2.13 2.13 0 0 0 2.91.83 2.13 2.13 0 0 1 .63-1.34c-2.22-.25-4.55-1.11-4.55-4.94a3.86 3.86 0 0 1 1.03-2.68 3.6 3.6 0 0 1 .1-2.64s.84-.27 2.75 1.02a9.48 9.48 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02a3.6 3.6 0 0 1 .1 2.64 3.86 3.86 0 0 1 1.03 2.68c0 3.84-2.34 4.68-4.57 4.93a2.38 2.38 0 0 1 .68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
      </svg>
    )
  }
  if (provider === 'microsoft.com') {
    return (
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <rect x="2" y="2" width="9.5" height="9.5" fill="#F25022" />
        <rect x="12.5" y="2" width="9.5" height="9.5" fill="#7FBA00" />
        <rect x="2" y="12.5" width="9.5" height="9.5" fill="#00A4EF" />
        <rect x="12.5" y="12.5" width="9.5" height="9.5" fill="#FFB900" />
      </svg>
    )
  }
  return (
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
  )
}

function normalizeProviders(list?: FirebaseProviderId[]): FirebaseProviderId[] {
  if (!Array.isArray(list) || list.length === 0) return [...DEFAULT_PROVIDERS]
  const valid = list.filter(
    (p): p is FirebaseProviderId =>
      p === 'google.com' || p === 'github.com' || p === 'microsoft.com'
  )
  return valid.length > 0 ? Array.from(new Set(valid)) : [...DEFAULT_PROVIDERS]
}

export function GoogleSignIn({ disabled, isLinked = false, onBusy, onLinked, onLogin }: Props) {
  const [config, setConfig] = useState<GoogleConfig | null>(null)
  const [popups, setPopups] = useState<Partial<Record<FirebaseProviderId, () => Promise<string>>>>(
    {}
  )
  const [activeProvider, setActiveProvider] = useState<FirebaseProviderId | null>(null)
  const [redirectOffer, setRedirectOffer] = useState<FirebaseProviderId | null>(null)
  const [error, setError] = useState('')
  const [linked, setLinked] = useState(isLinked)
  const [linkedLabel, setLinkedLabel] = useState('Social sign-in')
  const mountedRef = useRef(true)
  const busyRef = useRef(false)
  const isLoginMode = Boolean(onLogin)
  const onLoginRef = useRef(onLogin)
  const onBusyRef = useRef(onBusy)
  const onLinkedRef = useRef(onLinked)
  useLayoutEffect(() => {
    onLoginRef.current = onLogin
    onBusyRef.current = onBusy
    onLinkedRef.current = onLinked
  })

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    setLinked(isLinked)
    setError('')
    setRedirectOffer(null)
    if (!isLinked) {
      setLinkedLabel('Social sign-in')
    }
  }, [isLinked])

  async function exchangeToken(
    provider: FirebaseProviderId,
    idToken: string,
    mode: 'login' | 'link',
    canUpdate: () => boolean = () => mountedRef.current
  ) {
    const request = { method: 'POST', body: JSON.stringify({ idToken }) }
    if (mode === 'login') {
      const endpoint = provider === 'google.com' ? '/auth/firebase/google' : '/auth/firebase/login'
      const result = await fetchApi<{ data: Login }>(endpoint, request)
      if (canUpdate()) onLoginRef.current?.(result.data)
    } else {
      const result = await fetchApi<{ data: { linked: boolean } }>('/auth/firebase/link', request)
      if (!result.data?.linked) throw new Error('Could not connect this account.')
      if (canUpdate()) {
        setLinkedLabel(getProviderLabel(provider))
        setLinked(true)
        onLinkedRef.current?.()
      }
    }
  }

  useEffect(() => {
    if (linked && !isLoginMode) {
      setConfig(null)
      setPopups({})
      setError('')
      setRedirectOffer(null)
      return
    }
    let active = true
    void Promise.resolve(
      fetchApi<{ data: { config: GoogleConfig | null } }>('/auth/firebase/config')
    )
      .then(async response => {
        const loaded = response?.data?.config
        if (!loaded || !active) return
        const mod = await import('../services/firebaseGoogle')
        if (!active) return
        const providers = normalizeProviders(loaded.providers)
        const expectedMode: 'login' | 'link' = isLoginMode ? 'login' : 'link'

        // Consume any pending redirect result BEFORE initializing popup helpers so the
        // Firebase Auth singleton keeps browserSessionPersistence until redirect completes.
        if (typeof mod.hasPendingSocialRedirect === 'function' && mod.hasPendingSocialRedirect()) {
          const pendingProvider =
            typeof mod.peekPendingSocialRedirectProvider === 'function'
              ? (mod.peekPendingSocialRedirectProvider() ?? 'google.com')
              : 'google.com'
          let resolvedProvider: FirebaseProviderId = pendingProvider
          busyRef.current = true
          setActiveProvider(pendingProvider)
          onBusyRef.current?.(true)
          try {
            const redirected = await mod.consumeSocialRedirect(loaded)
            if (!active) return
            if (redirected) {
              if (typeof mod.acknowledgeSocialRedirect === 'function') {
                mod.acknowledgeSocialRedirect()
              }
              if (redirected.mode !== expectedMode) {
                setError(
                  redirected.mode === 'link'
                    ? 'Open Account Settings to finish connecting your account.'
                    : 'Return to Sign In to complete that sign-in attempt.'
                )
              } else {
                resolvedProvider = redirected.provider
                setActiveProvider(redirected.provider)
                await exchangeToken(
                  redirected.provider,
                  redirected.idToken,
                  expectedMode,
                  () => active && mountedRef.current
                )
              }
            }
          } catch (err) {
            if (active) setError(getSocialErrorMessage(err, resolvedProvider))
          } finally {
            if (active) {
              busyRef.current = false
              onBusyRef.current?.(false)
              setActiveProvider(null)
            }
          }
        }

        if (!active) return
        const nextPopups: Partial<Record<FirebaseProviderId, () => Promise<string>>> = {}
        for (const p of providers) {
          if (typeof mod.socialPopup === 'function') {
            nextPopups[p] = mod.socialPopup(loaded, p)
          } else if (p === 'google.com') {
            nextPopups[p] = mod.googlePopup(loaded)
          }
        }
        setConfig({ ...loaded, providers })
        setPopups(nextPopups)
      })
      .catch(() => {
        /* Password sign-in remains available if Firebase cannot load. */
      })
    return () => {
      active = false
    }
  }, [linked, isLoginMode])

  if (linked && !isLoginMode) {
    return (
      <p role="status" className="p-4 font-semibold text-emerald-700 dark:text-emerald-300">
        {linkedLabel} is connected to this account.
      </p>
    )
  }

  const providers = config?.providers ?? []
  if (!config || providers.length === 0) return null

  const busy = activeProvider !== null

  async function connect(provider: FirebaseProviderId) {
    const popupFn =
      provider === 'github.com'
        ? popups['github.com']
        : provider === 'microsoft.com'
          ? popups['microsoft.com']
          : popups['google.com']
    if (!popupFn || busy || busyRef.current || disabled) return
    busyRef.current = true
    setActiveProvider(provider)
    setRedirectOffer(null)
    onBusyRef.current?.(true)
    setError('')
    try {
      const idToken = await popupFn()
      await exchangeToken(provider, idToken, isLoginMode ? 'login' : 'link')
    } catch (err) {
      if (mountedRef.current) {
        setError(getSocialErrorMessage(err, provider))
        if (isPopupUnavailableError(err)) setRedirectOffer(provider)
      }
    } finally {
      busyRef.current = false
      onBusyRef.current?.(false)
      if (mountedRef.current) {
        setActiveProvider(null)
      }
    }
  }

  async function continueViaRedirect(provider: FirebaseProviderId) {
    if (!config || busy || busyRef.current || disabled) return
    busyRef.current = true
    setActiveProvider(provider)
    setError('')
    onBusyRef.current?.(true)
    try {
      const { socialRedirect } = await import('../services/firebaseGoogle')
      await socialRedirect(config, provider, isLoginMode ? 'login' : 'link')
    } catch (err) {
      busyRef.current = false
      onBusyRef.current?.(false)
      if (mountedRef.current) {
        setError(getSocialErrorMessage(err, provider))
        setActiveProvider(null)
      }
    }
  }

  return (
    <div className="relative z-10 space-y-2.5 mb-3">
      {providers.map(provider => {
        const label = getProviderLabel(provider)
        const isCurrent = activeProvider === provider
        const buttonTone =
          provider === 'github.com'
            ? 'border-slate-300 dark:border-slate-600 bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700'
            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
        return (
          <motion.button
            key={provider}
            type="button"
            onClick={() => void connect(provider)}
            disabled={busy || disabled}
            aria-busy={isCurrent}
            whileHover={{ y: -1, scale: 1.008 }}
            whileTap={{ scale: 0.985 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className={`flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border px-4 py-3 text-sm font-semibold shadow-sm transition-colors focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60 ${buttonTone}`}
          >
            {isCurrent ? (
              <Loader2 className="h-5 w-5 animate-spin text-indigo-400" aria-hidden="true" />
            ) : (
              <ProviderIcon provider={provider} />
            )}
            <span>
              {isCurrent
                ? 'Connecting…'
                : onLogin
                  ? `Continue with ${label}`
                  : `Connect ${label} account`}
            </span>
          </motion.button>
        )
      })}
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-sm text-rose-700 dark:text-rose-300"
        >
          {error}
        </p>
      )}
      {redirectOffer && (
        <button
          type="button"
          onClick={() => void continueViaRedirect(redirectOffer)}
          disabled={busy || disabled}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-2 text-sm font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-60"
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          <span>Continue with {getProviderLabel(redirectOffer)} via redirect instead</span>
        </button>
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
