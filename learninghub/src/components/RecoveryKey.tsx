import { useState, type FormEvent } from 'react'
import { KeyRound } from 'lucide-react'
import { fetchApi } from '../utils/api'
import { Button } from './ui/Button'

export default function RecoveryKey() {
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const currentPassword = new FormData(event.currentTarget).get('currentPassword')
    setError('')
    setBusy(true)
    try {
      const result = await fetchApi('/auth/recovery-key', {
        method: 'POST',
        body: JSON.stringify({ currentPassword }),
      })
      const value = result?.data?.key ?? result?.key
      if (typeof value !== 'string' || !/^[0-9a-f]{32}$/.test(value))
        throw new Error('Unable to create a key. Try again.')
      setKey(value)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create a key. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="p-6 sm:p-8 rounded-[2rem] shadow-xl bg-white dark:bg-gray-900 text-gray-900 dark:text-white space-y-4">
      <h2 className="font-bold text-xl flex gap-3 items-center">
        <KeyRound className="text-violet-500" aria-hidden />
        Password recovery key
      </h2>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Reset your password without email. Each key works once for up to 365 days. Creating a key or
        changing your password invalidates the previous key. Two-factor authentication stays on if
        enabled.
      </p>
      {key ? (
        <div className="space-y-3">
          <p role="status">
            Save this key in your password manager. It will only be shown here once.
          </p>
          <code className="select-all block rounded-xl p-4 bg-violet-50 dark:bg-violet-950 text-base break-all">
            {key.match(/.{4}/g)?.join('-')}
          </code>
          <Button onClick={() => setKey('')}>I saved my key</Button>
        </div>
      ) : (
        <form onSubmit={e => void create(e)} className="space-y-3">
          <label className="block text-sm font-medium">
            Confirm current password
            <input
              required
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              maxLength={128}
              className="mt-2 w-full min-h-12 px-4 rounded-xl border border-gray-300 dark:border-gray-600 bg-transparent text-base"
            />
          </label>
          {error && (
            <p role="alert" className="text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          <Button type="submit" isLoading={busy} disabled={busy}>
            Create new recovery key
          </Button>
        </form>
      )}
    </section>
  )
}
