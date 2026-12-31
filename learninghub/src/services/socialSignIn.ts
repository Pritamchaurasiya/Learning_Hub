import { authDestination } from '../utils/authDestination'
import { fetchApi } from '../utils/api'

export type Provider = 'google' | 'github'
export type Signup = { email: string; provider: Provider }
type Pending = {
  state: string
  provider: Provider
  link: boolean
  from: ReturnType<typeof authDestination>
}
type Callback = { link: boolean; provider: Provider; state: string; code: string }
const marker = 'learninghub.social'
let callback: Callback | undefined

export const isProvider = (name: unknown): name is Provider =>
  name === 'google' || name === 'github'
export const providerName = (provider: Provider) => (provider === 'google' ? 'Google' : 'GitHub')

export async function postSocial<T>(action: string, body: object) {
  const result = await fetchApi<{ data: T }>(`/auth/social/${action}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  return result.data
}

export async function beginSocial(
  provider: Provider,
  locationState: unknown,
  currentPassword?: string
) {
  const link = currentPassword !== undefined
  const { url } = await postSocial<{ url: string }>(link ? 'connect/start' : 'start', {
    provider,
    currentPassword,
  })
  const target = new URL(url)
  const state = target.searchParams.get('state')
  const expected =
    provider === 'google'
      ? 'https://accounts.google.com/o/oauth2/v2/auth'
      : 'https://github.com/login/oauth/authorize'
  if (target.origin + target.pathname !== expected || !state)
    throw new Error('Provider unavailable.')
  const pending: Pending = { provider, link, state, from: authDestination(locationState) }
  try {
    sessionStorage.setItem(marker, JSON.stringify(pending))
  } catch {
    throw new Error('Allow session storage or use your password instead.')
  }
  window.location.assign(target.href)
}

// Called once before monitoring and React Router. Never put codes in history,
// persisted app state, analytics or the destination URL.
export function captureSocialReturn() {
  const provider = /^\/auth\/callback\/(google|github)\/?$/.exec(location.pathname)?.[1]
  if (!isProvider(provider)) return
  const params = new URLSearchParams(location.search)
  let pending: Pending | null = null
  try {
    const raw = sessionStorage.getItem(marker)
    sessionStorage.removeItem(marker)
    pending = raw ? JSON.parse(raw) : null
  } catch {
    pending = null
  }
  const state = params.get('state') ?? ''
  const matches = Boolean(state && pending?.provider === provider && pending.state === state)
  const link = matches && pending?.link === true
  const from = matches ? authDestination({ from: pending?.from }) : '/dashboard'
  callback = {
    provider,
    link,
    state,
    code: matches && !params.has('error') ? (params.get('code') ?? '') : '',
  }
  history.replaceState({ usr: { from }, idx: 0 }, '', link ? '/settings' : '/auth')
}

export function takeSocialReturn(link: boolean) {
  if (callback?.link !== link) return
  const result = callback
  callback = undefined
  return result
}
