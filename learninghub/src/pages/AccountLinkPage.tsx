import { useState, useEffect, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { KeyRound, MailCheck, CheckCircle2, Eye, EyeOff } from 'lucide-react'
import { SEO } from '../components/SEO'
import { Button } from '../components/ui/Button'
import { fetchApi } from '../utils/api'
import { useStore } from '../stores/useStore'

const inputClass =
  'mt-1.5 w-full min-h-12 rounded-xl border border-gray-300 bg-transparent px-3 text-base focus:ring-2 focus:ring-violet-500 dark:border-gray-600'

const SYMBOL_RE = /[^A-Za-z0-9]/
// Keep in sync with backend validatePasswordStrength in backend/src/config/security.ts
const COMMON_PASSWORD_PATTERNS = [
  'password',
  '123456',
  'qwerty',
  'abc123',
  'letmein',
  'welcome',
  'admin',
  'login',
  'master',
  'root',
] as const

const hasCommonPasswordPattern = (pass: string) => {
  const lower = pass.toLowerCase()
  return COMMON_PASSWORD_PATTERNS.some(pattern => lower.includes(pattern))
}

export default function AccountLinkPage() {
  const location = useLocation()
  const verify = location.pathname === '/verify-email'
  const manual = location.pathname === '/forgot-password'
  const [token] = useState(
    () =>
      new URLSearchParams(location.hash.slice(1)).get('token') ??
      new URLSearchParams(location.search).get('token') ??
      ''
  )
  const valid = manual || /^[a-f0-9]{64}$/.test(token)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [isAuthenticatedAfterDone, setIsAuthenticatedAfterDone] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)
  const Icon = done ? CheckCircle2 : verify ? MailCheck : KeyRound
  const title = verify ? 'Verify your email' : 'Reset your password'
  useEffect(() => {
    if (token) window.history.replaceState(window.history.state, '', location.pathname)
  }, [token, location.pathname])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!valid || busy || done) return
    const data = new FormData(event.currentTarget)
    const key = manual ? String(data.get('key')).replace(/[\s-]/g, '').toLowerCase() : token
    const newPassword = String(data.get('password'))
    if (manual && !/^[0-9a-f]{32}$/.test(key))
      return setError('Enter the complete 32-character recovery key.')
    if (!verify) {
      if (newPassword.length < 8 || newPassword.length > 128)
        return setError('Password must be between 8 and 128 characters.')
      if (newPassword !== data.get('confirmation')) return setError('Passwords do not match.')
      if (
        !/[a-z]/.test(newPassword) ||
        !/[A-Z]/.test(newPassword) ||
        !/[0-9]/.test(newPassword) ||
        !SYMBOL_RE.test(newPassword)
      )
        return setError('Include uppercase and lowercase letters, a number and a symbol.')
      if (hasCommonPasswordPattern(newPassword))
        return setError('Avoid common words or sequences (e.g. password, 123456, admin, qwerty).')
    }
    setBusy(true)
    setError('')
    let succeeded = false
    try {
      await fetchApi(verify ? '/auth/verify-email' : '/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(verify ? { token } : { token: key, newPassword }),
      })
      succeeded = true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.')
    } finally {
      setBusy(false)
    }
    if (!succeeded) return
    const state = useStore.getState()
    if (state.auth.isAuthenticated) {
      if (verify) {
        setIsAuthenticatedAfterDone(true)
        await state.fetchMe().catch(() => {})
      } else {
        await state.logout(true).catch(() => {})
      }
    }
    setDone(true)
  }
  return (
    <main className="min-h-[100dvh] bg-slate-50 dark:bg-gray-950 grid place-items-center p-4 text-gray-950 dark:text-white">
      <SEO title={`${title} - LearningHub`} noindex />
      <section className="w-full max-w-md min-w-0 rounded-3xl border border-slate-200 bg-white p-5 shadow-lg sm:p-8 dark:bg-gray-900 dark:border-gray-700">
        <Icon aria-hidden className="mb-4 text-violet-600 dark:text-violet-400" size={32} />
        <h1 className="font-bold tracking-tight text-2xl mb-3">{title}</h1>
        {done ? (
          <div className="space-y-4">
            <p role="status">
              {verify
                ? 'Your email has been verified.'
                : 'Password updated. Sign in again and save a new recovery key in Settings.'}
            </p>
            <Link
              to={verify && isAuthenticatedAfterDone ? '/dashboard' : '/auth'}
              className="flex min-h-12 w-full items-center justify-center rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 transition-colors"
            >
              {verify && isAuthenticatedAfterDone ? 'Go to Dashboard' : 'Sign In Now'}
            </Link>
          </div>
        ) : !valid ? (
          <p role="alert">This link is incomplete. Open the full link from your email.</p>
        ) : (
          <form onSubmit={e => void submit(e)} className="space-y-4 text-sm" noValidate>
            {verify ? (
              <p>Confirm that you want to verify this email for your LearningHub account.</p>
            ) : (
              <>
                {manual && (
                  <>
                    <p>
                      Use the one-time key you saved in Settings. If you’re signed in on another
                      device, you can create a key there with your current password. Email recovery
                      is unavailable.
                    </p>
                    <div>
                      <label htmlFor="recovery-key" className="block font-medium">
                        Recovery key
                      </label>
                      <div className="relative">
                        <input
                          id="recovery-key"
                          className={`${inputClass} font-mono pr-12`}
                          type={showKey ? 'text' : 'password'}
                          autoComplete="off"
                          spellCheck={false}
                          name="key"
                          maxLength={64}
                          aria-invalid={Boolean(error)}
                          aria-describedby={error ? 'account-link-error' : undefined}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey(v => !v)}
                          aria-label={showKey ? 'Hide recovery key' : 'Show recovery key'}
                          aria-pressed={showKey}
                          aria-controls="recovery-key"
                          className="absolute right-0 bottom-0 grid h-12 w-11 place-items-center rounded-r-xl text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                        >
                          {showKey ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  </>
                )}
                <div>
                  <label htmlFor="new-password" className="block font-medium">
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="new-password"
                      className={`${inputClass} pr-12`}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      name="password"
                      minLength={8}
                      maxLength={128}
                      aria-invalid={Boolean(error)}
                      aria-describedby={error ? 'rules account-link-error' : 'rules'}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(v => !v)}
                      aria-label={showPassword ? 'Hide new password' : 'Show new password'}
                      aria-pressed={showPassword}
                      aria-controls="new-password"
                      className="absolute right-0 bottom-0 grid h-12 w-11 place-items-center rounded-r-xl text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
                <p id="rules" className="text-gray-600 dark:text-gray-300">
                  Use 8–128 characters with uppercase, lowercase, a number, a symbol, and no common
                  words (e.g. password, 123456, admin, qwerty).
                </p>
                <div>
                  <label htmlFor="confirm-password" className="block font-medium">
                    Confirm new password
                  </label>
                  <div className="relative">
                    <input
                      id="confirm-password"
                      className={`${inputClass} pr-12`}
                      type={showConfirmation ? 'text' : 'password'}
                      autoComplete="new-password"
                      name="confirmation"
                      minLength={8}
                      maxLength={128}
                      aria-invalid={Boolean(error)}
                      aria-describedby={error ? 'account-link-error' : undefined}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmation(v => !v)}
                      aria-label={
                        showConfirmation ? 'Hide confirm password' : 'Show confirm password'
                      }
                      aria-pressed={showConfirmation}
                      aria-controls="confirm-password"
                      className="absolute right-0 bottom-0 grid h-12 w-11 place-items-center rounded-r-xl text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    >
                      {showConfirmation ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            )}
            {error && (
              <p id="account-link-error" role="alert" className="text-red-700 dark:text-red-300">
                {error}
              </p>
            )}
            <Button type="submit" fullWidth disabled={busy} isLoading={busy}>
              {verify ? 'Verify email' : 'Reset password'}
            </Button>
          </form>
        )}
        <div className="mt-5 flex flex-wrap gap-4 text-sm text-violet-700 dark:text-violet-300 font-medium">
          {!done && (
            <Link
              to="/auth"
              className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
            >
              Back to sign in
            </Link>
          )}
          {!manual && !verify && !done && (
            <Link
              to="/forgot-password"
              className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
            >
              Use a recovery key
            </Link>
          )}
        </div>
      </section>
    </main>
  )
}
