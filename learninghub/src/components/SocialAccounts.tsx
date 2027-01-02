import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Loader2, ShieldCheck } from 'lucide-react'
import { fetchApi } from '../utils/api'
import {
  beginSocial,
  isProvider,
  providerName,
  postSocial,
  takeSocialReturn,
  type Provider,
  type Signup,
} from '../services/socialSignIn'
import type { User } from '../types/user'
import { ProviderIcon } from './ProviderIcon'

type Login = { user: User } | { mfaRequired: true; mfaSessionToken: string }
type Result = Login | { signup: Signup } | { linked: true }
type Props = {
  disabled?: boolean
  onBusy?: (busy: boolean) => void
  onLogin?: (result: Login) => void
  onSignup?: (signup: Signup) => void
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Connection failed. Please try again.'
}

export function SocialAccounts({ disabled, onBusy, onLogin, onSignup }: Props) {
  const location = useLocation()
  const link = !onLogin
  const [available, setAvailable] = useState<Provider[]>([])
  const [connected, setConnected] = useState<Provider[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selection, select] = useState<Provider | null>(null)
  const [revision, refresh] = useState(0)
  const started = useRef(false)
  const section = useRef<HTMLElement>(null)
  const [discoveryFailed, setDiscoveryFailed] = useState(false)

  useEffect(() => {
    if (started.current && (notice || error)) {
      section.current?.scrollIntoView?.({ block: 'center' })
    }
  }, [notice, error])

  useEffect(() => {
    let active = true
    const path = link ? 'connections' : 'providers'
    void fetchApi<{ data: { providers: Provider[]; linked?: Provider[] } }>(
      `/auth/social/${path}`,
      { bypassCache: link }
    )
      .then(({ data }) => {
        if (!active || !Array.isArray(data?.providers)) return
        setDiscoveryFailed(false)
        setAvailable(data.providers.filter(isProvider))
        setConnected(data.linked?.filter(isProvider) ?? [])
      })
      .catch(() => {
        if (active) setDiscoveryFailed(true)
      })
    return () => {
      active = false
    }
  }, [link, revision])

  useEffect(() => {
    if (started.current) return
    const callback = takeSocialReturn(link)
    if (!callback) return
    started.current = true
    if (!callback.code) {
      setError('Sign-in was cancelled or expired. Please try again.')
      return
    }
    setBusy(true)
    onBusy?.(true)
    void postSocial<Result>(link ? 'connect/finish' : 'login', callback)
      .then(result => {
        if ('linked' in result && link) {
          setNotice(`${providerName(callback.provider)} connected.`)
          refresh(n => n + 1)
        } else if ('signup' in result) onSignup?.(result.signup)
        else if ('user' in result || 'mfaRequired' in result) onLogin?.(result)
        else throw new Error('Could not complete sign-in.')
      })
      .catch(err => setError(message(err)))
      .finally(() => {
        setBusy(false)
        onBusy?.(false)
      })
  }, [link, onBusy, onLogin, onSignup])

  async function choose(provider: Provider, password?: string) {
    if (busy || disabled) return
    setBusy(true)
    onBusy?.(true)
    setError('')
    setNotice('')
    try {
      if (link && connected.includes(provider)) {
        await postSocial('remove', { provider, currentPassword: password })
        setConnected(previous => previous.filter(item => item !== provider))
        select(null)
        setNotice(`${providerName(provider)} disconnected. You can still use your password.`)
      } else {
        await beginSocial(provider, location.state, password)
      }
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
      onBusy?.(false)
    }
  }

  const providers = [...new Set([...available, ...connected])]
  if (!providers.length && !busy && !error && !notice && !discoveryFailed) return null
  const removing = selection && connected.includes(selection)
  return (
    <section
      ref={section}
      aria-label={link ? 'Connected accounts' : 'Other sign-in methods'}
      className={
        link
          ? 'space-y-4 rounded-[2rem] bg-white p-6 shadow-xl dark:bg-gray-900 sm:p-8'
          : 'space-y-3'
      }
    >
      {link && (
        <>
          <h2 className="flex gap-3 items-center text-xl font-bold">
            <ShieldCheck className="text-indigo-500" aria-hidden />
            Connected accounts
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Connect a verified account with the same email as your LearningHub profile. Your
            password and two-step verification stay in place.
          </p>
        </>
      )}
      {discoveryFailed && (
        <button
          type="button"
          disabled={disabled || busy}
          className="min-h-11 text-sm font-medium underline underline-offset-4"
          onClick={() => {
            setDiscoveryFailed(false)
            refresh(n => n + 1)
          }}
        >
          Retry loading sign-in options
        </button>
      )}
      {providers.length > 0 && (
        <div
          className={
            link
              ? 'grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr))]'
              : 'grid auto-cols-fr grid-flow-col gap-2'
          }
        >
          {providers.map(provider => {
            const connectedHere = connected.includes(provider)
            return (
              <button
                type="button"
                key={provider}
                disabled={busy || disabled}
                aria-label={`${link ? (connectedHere ? 'Disconnect' : 'Connect') : 'Continue with'} ${providerName(provider)}`}
                onClick={() => {
                  if (link) {
                    select(provider)
                    setNotice('')
                    setError('')
                  } else void choose(provider)
                }}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-2 py-3 text-sm font-semibold text-slate-900 hover:border-indigo-400 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-indigo-500 motion-safe:transition motion-safe:active:scale-[0.98] disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
              >
                <ProviderIcon provider={provider === 'google' ? 'google.com' : 'github.com'} />
                <span>
                  {link
                    ? connectedHere
                      ? 'Disconnect '
                      : 'Connect '
                    : providers.length === 1
                      ? 'Continue with '
                      : ''}
                  {providerName(provider)}
                </span>
              </button>
            )
          })}
        </div>
      )}
      {link && selection && (
        <form
          key={selection}
          className="space-y-3"
          onSubmit={event => {
            event.preventDefault()
            const form = event.currentTarget
            const password = String(new FormData(form).get('currentPassword') ?? '')
            form.reset()
            void choose(selection, password)
          }}
        >
          <label className="block text-sm font-medium">
            Confirm current password
            <input
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-transparent px-4 text-base focus:ring-2 focus:ring-indigo-500 dark:border-slate-600"
              required
              type="password"
              autoComplete="current-password"
              name="currentPassword"
              maxLength={128}
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="min-h-12 rounded-xl bg-indigo-700 px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            {removing ? 'Confirm disconnect from' : 'Continue to'} {providerName(selection)}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              select(null)
              setError('')
            }}
            className="min-h-12 px-4 text-sm"
          >
            Cancel
          </button>
        </form>
      )}
      {busy && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden />
          Checking your account…
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100"
        >
          {error}
        </p>
      )}
    </section>
  )
}
