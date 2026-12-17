import { useState, useEffect, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { KeyRound, MailCheck, CheckCircle2 } from 'lucide-react'
import { SEO } from '../components/SEO'
import { Button } from '../components/ui/Button'
import { fetchApi } from '../utils/api'
import { useStore } from '../stores/useStore'

const inputClass =
  'mt-1.5 w-full min-h-12 rounded-xl border border-gray-300 bg-transparent px-3 text-base focus:ring-2 focus:ring-violet-500 dark:border-gray-600'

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
      if (newPassword !== data.get('confirmation')) return setError('Passwords do not match.')
      if (
        !/[a-z]/.test(newPassword) ||
        !/[A-Z]/.test(newPassword) ||
        !/[0-9]/.test(newPassword) ||
        !/[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/.test(newPassword)
      )
        return setError('Include uppercase and lowercase letters, a number and a symbol.')
    }
    setBusy(true)
    setError('')
    try {
      await fetchApi(verify ? '/auth/verify-email' : '/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(verify ? { token } : { token: key, newPassword }),
      })
      const state = useStore.getState()
      if (state.auth.isAuthenticated) {
        if (verify) void state.fetchMe()
        else await state.logout(true)
      }
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="min-h-[100dvh] bg-slate-50 dark:bg-gray-950 grid place-items-center p-4 text-gray-950 dark:text-white">
      <SEO title={`${title} - LearningHub`} noindex />
      <section className="w-full max-w-md min-w-0 rounded-3xl border border-slate-200 bg-white p-5 shadow-lg sm:p-8 dark:bg-gray-900 dark:border-gray-700">
        <Icon aria-hidden className="mb-4 text-violet-600 dark:text-violet-400" size={32} />
        <h1 className="font-bold tracking-tight text-2xl mb-3">{title}</h1>
        {done ? (
          <p role="status">
            {verify
              ? 'Your email has been verified.'
              : 'Password updated. Sign in again and save a new recovery key in Settings.'}
          </p>
        ) : !valid ? (
          <p role="alert">This link is incomplete. Open the full link from your email.</p>
        ) : (
          <form onSubmit={e => void submit(e)} className="space-y-4 text-sm">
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
                    <label className="block font-medium">
                      Recovery key
                      <input
                        className={`${inputClass} font-mono`}
                        type="password"
                        autoComplete="off"
                        name="key"
                        maxLength={64}
                        required
                      />
                    </label>
                  </>
                )}
                <label className="block font-medium">
                  New password
                  <input
                    className={inputClass}
                    type="password"
                    autoComplete="new-password"
                    name="password"
                    minLength={8}
                    maxLength={128}
                    required
                    aria-describedby="rules"
                  />
                </label>
                <p id="rules" className="text-gray-600 dark:text-gray-300">
                  Use 8–128 characters with uppercase, lowercase, a number and a symbol.
                </p>
                <label className="block font-medium">
                  Confirm new password
                  <input
                    className={inputClass}
                    type="password"
                    autoComplete="new-password"
                    name="confirmation"
                    minLength={8}
                    maxLength={128}
                    required
                  />
                </label>
              </>
            )}
            {error && (
              <p role="alert" className="text-red-700 dark:text-red-300">
                {error}
              </p>
            )}
            <Button type="submit" fullWidth disabled={busy} isLoading={busy}>
              {verify ? 'Verify email' : 'Reset password'}
            </Button>
          </form>
        )}
        <div className="mt-5 flex flex-wrap gap-4 text-sm text-violet-700 dark:text-violet-300 font-medium">
          <Link to="/auth">Back to sign in</Link>
          {!manual && !verify && !done && <Link to="/forgot-password">Use a recovery key</Link>}
        </div>
      </section>
    </main>
  )
}
