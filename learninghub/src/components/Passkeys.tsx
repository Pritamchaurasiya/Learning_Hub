import { useEffect, useState, type FormEvent } from 'react'
import { Fingerprint, Loader2, ShieldCheck } from 'lucide-react'
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'
import type { User } from '../types/user'
import { fetchApi } from '../utils/api'

type Login = { user: User } | { mfaRequired: true; mfaSessionToken: string }
export const passkeysSupported = () =>
  window.isSecureContext && typeof window.PublicKeyCredential !== 'undefined'

async function post<T>(path: string, body: object = {}) {
  const response = await fetchApi<{ data: T }>(`/auth/passkeys/${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  return response.data
}

export async function registerWithPasskey(email: string, password: string) {
  const [{ startRegistration }, { options, userId }] = await Promise.all([
    import('@simplewebauthn/browser'),
    post<{ options: PublicKeyCredentialCreationOptionsJSON; userId: string }>('register/options', {
      email,
    }),
  ])
  const credential = await startRegistration({ optionsJSON: options }).catch(() => {
    throw new Error('Passkey setup didn’t finish. Try again or use a password instead.')
  })
  return post<{ user: User }>('register', { email, password, userId, credential })
}

export const passkeyButtonClass =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-3 text-sm font-semibold text-indigo-800 hover:bg-indigo-100 focus-visible:ring-2 focus-visible:ring-indigo-500 motion-safe:transition motion-safe:active:scale-[0.98] disabled:opacity-60 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-100'

export function PasskeyLogin({
  disabled,
  onBusy,
  onLogin,
}: {
  disabled: boolean
  onBusy: (busy: boolean) => void
  onLogin: (result: Login) => void
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!passkeysSupported()) return null

  async function connect() {
    if (busy || disabled) return
    setBusy(true)
    onBusy(true)
    setFailed(false)
    try {
      const [{ startAuthentication }, optionsJSON] = await Promise.all([
        import('@simplewebauthn/browser'),
        post<PublicKeyCredentialRequestOptionsJSON>('login/options'),
      ])
      const credential = await startAuthentication({ optionsJSON })
      const result = await post<Login>('login', { credential })
      if (!result || !('user' in result ? result.user?.id : result.mfaSessionToken))
        throw new Error('Incomplete response')
      onLogin(result)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
      onBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={busy || disabled}
        aria-busy={busy}
        onClick={() => void connect()}
        className={passkeyButtonClass}
      >
        {busy ? (
          <Loader2 className="h-5 w-5 motion-safe:animate-spin" aria-hidden />
        ) : (
          <Fingerprint className="h-5 w-5" aria-hidden />
        )}
        {busy ? 'Waiting for your device…' : 'Continue with a passkey'}
      </button>
      {failed && (
        <p
          role="alert"
          className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100"
        >
          Passkey sign-in didn’t finish. Try again or use your password. To set up a passkey, open
          Settings → Account &amp; Password after signing in.
        </p>
      )}
    </div>
  )
}

export function PasskeySettings() {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    void fetchApi<{ data: { enabled: boolean } }>('/auth/passkeys', { bypassCache: true })
      .then(({ data }) => {
        if (active) setEnabled(data.enabled)
      })
      .catch(() => {
        if (active) setError('Could not check your passkey status.')
      })
    return () => {
      active = false
    }
  }, [retry])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || enabled === null) return
    const form = event.currentTarget
    const currentPassword = new FormData(form).get('currentPassword')
    setBusy(true)
    setError('')
    try {
      if (enabled) {
        await post('remove', { currentPassword })
      } else {
        const [{ startRegistration }, optionsJSON] = await Promise.all([
          import('@simplewebauthn/browser'),
          post<PublicKeyCredentialCreationOptionsJSON>('enroll/options', { currentPassword }),
        ])
        const credential = await startRegistration({ optionsJSON })
        await post('enroll', { credential })
      }
      setEnabled(!enabled)
    } catch (err) {
      setError(
        err instanceof Error && err.message === 'Check your current password.'
          ? err.message
          : 'Passkey change didn’t finish. Check your password and try again.'
      )
    } finally {
      form.reset()
      setBusy(false)
    }
  }

  return (
    <section className="space-y-4 rounded-[2rem] bg-white p-6 text-gray-900 shadow-xl dark:bg-gray-900 dark:text-white sm:p-8">
      <h2 className="flex items-center gap-3 text-xl font-bold">
        <Fingerprint aria-hidden className="text-indigo-500" />
        Passkey
      </h2>
      <p role="status" className="flex items-center gap-2 text-sm font-semibold">
        {enabled && <ShieldCheck aria-hidden className="h-5 w-5 text-emerald-500" />}
        {enabled === null
          ? error
            ? 'Status unavailable'
            : 'Checking…'
          : enabled
            ? 'Passkey enabled'
            : 'No passkey connected'}
      </p>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {enabled
          ? 'Removing this passkey stops it working on all synced devices. You can still sign in with your password. A password reset also removes the passkey.'
          : 'Sign in with your fingerprint, face or device PIN. Your biometric data stays on your device. Your password remains available. Resetting it removes your passkey.'}
      </p>
      {error && (
        <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
          {error}
        </p>
      )}
      {enabled === null ? (
        error && (
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => {
              setError('')
              setRetry(n => n + 1)
            }}
          >
            Retry
          </button>
        )
      ) : !enabled && !passkeysSupported() ? (
        <p>Use a passkey-compatible browser over HTTPS to set up a passkey.</p>
      ) : (
        <form onSubmit={e => void submit(e)} className="space-y-3">
          <label className="block text-sm font-medium">
            Current password
            <input
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-transparent px-4 text-base focus:ring-2 focus:ring-indigo-500 dark:border-slate-600"
              type="password"
              name="currentPassword"
              required
              autoComplete="current-password"
              maxLength={128}
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className={`min-h-12 w-full rounded-xl px-5 text-sm font-semibold text-white motion-safe:transition motion-safe:active:scale-[0.98] disabled:opacity-60 sm:w-auto ${enabled ? 'bg-rose-700 hover:bg-rose-800' : 'bg-indigo-600 hover:bg-indigo-700'}`}
          >
            {busy ? 'Please wait…' : enabled ? 'Remove passkey' : 'Create passkey'}
          </button>
        </form>
      )}
    </section>
  )
}
