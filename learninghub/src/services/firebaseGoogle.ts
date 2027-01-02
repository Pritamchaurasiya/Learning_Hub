import { getApps, initializeApp } from 'firebase/app'
import {
  GithubAuthProvider,
  GoogleAuthProvider,
  OAuthProvider,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  getRedirectResult,
  inMemoryPersistence,
  initializeAuth,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth'

export type FirebaseProviderId = 'google.com' | 'github.com' | 'microsoft.com'

export interface GoogleConfig {
  projectId: string
  apiKey: string
  appId: string
  authDomain: string
  providers?: FirebaseProviderId[]
}

const REDIRECT_MARKER_KEY = 'lh_fb_redirect'
const REDIRECT_MARKER_TTL_MS = 10 * 60 * 1000
type RedirectMarker = { provider: FirebaseProviderId; mode: 'login' | 'link'; ts: number }
type RedirectResult = { provider: FirebaseProviderId; mode: 'login' | 'link'; idToken: string }
let pendingRedirectPromise: Promise<RedirectResult | null> | null = null

function getFirebaseAuth(config: GoogleConfig, useSessionPersistence = false) {
  const name = `learninghub-${config.projectId}`
  const app = getApps().find(item => item.name === name) ?? initializeApp(config, name)
  try {
    return initializeAuth(app, {
      persistence: useSessionPersistence ? browserSessionPersistence : inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    })
  } catch {
    return getAuth(app)
  }
}

function buildProvider(providerId: FirebaseProviderId) {
  if (providerId === 'github.com') {
    const github = new GithubAuthProvider()
    github.setCustomParameters({ allow_signup: 'true' })
    return github
  }
  if (providerId === 'microsoft.com') {
    // Ensure Firebase Console restricts Microsoft Entra ID to allowed tenant(s) if enterprise-only.
    const microsoft = new OAuthProvider('microsoft.com')
    microsoft.setCustomParameters({ prompt: 'select_account' })
    return microsoft
  }
  const google = new GoogleAuthProvider()
  google.setCustomParameters({ prompt: 'select_account' })
  return google
}

function readRedirectMarker(): RedirectMarker | null {
  try {
    const raw = sessionStorage.getItem(REDIRECT_MARKER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<RedirectMarker>
    if (
      (parsed.provider === 'google.com' ||
        parsed.provider === 'github.com' ||
        parsed.provider === 'microsoft.com') &&
      (parsed.mode === 'login' || parsed.mode === 'link') &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts <= REDIRECT_MARKER_TTL_MS &&
      parsed.ts <= Date.now() + 30_000
    ) {
      return { provider: parsed.provider, mode: parsed.mode, ts: parsed.ts }
    }
    sessionStorage.removeItem(REDIRECT_MARKER_KEY)
    return null
  } catch {
    return null
  }
}

function clearRedirectMarker() {
  try {
    sessionStorage.removeItem(REDIRECT_MARKER_KEY)
  } catch {
    // ignore storage errors
  }
}

export function hasPendingSocialRedirect(): boolean {
  return readRedirectMarker() !== null
}

export function peekPendingSocialRedirectProvider(): FirebaseProviderId | null {
  return readRedirectMarker()?.provider ?? null
}

export function socialPopup(config: GoogleConfig, providerId: FirebaseProviderId = 'google.com') {
  const auth = getFirebaseAuth(config, false)
  const provider = buildProvider(providerId)
  // Trigger the popup synchronously in the click handler, including on mobile Safari.
  return async () => {
    try {
      const credential = await signInWithPopup(auth, provider)
      return await credential.user.getIdToken()
    } finally {
      await signOut(auth).catch(() => {})
    }
  }
}

export function googlePopup(config: GoogleConfig) {
  return socialPopup(config, 'google.com')
}

export async function socialRedirect(
  config: GoogleConfig,
  providerId: FirebaseProviderId,
  mode: 'login' | 'link'
): Promise<void> {
  const auth = getFirebaseAuth(config, true)
  try {
    sessionStorage.setItem(
      REDIRECT_MARKER_KEY,
      JSON.stringify({ provider: providerId, mode, ts: Date.now() } satisfies RedirectMarker)
    )
  } catch {
    throw new Error('Enable browser storage or allow pop-ups to complete redirect sign-in.')
  }
  try {
    await setPersistence(auth, browserSessionPersistence)
    await signInWithRedirect(auth, buildProvider(providerId))
  } catch (err) {
    clearRedirectMarker()
    await setPersistence(auth, inMemoryPersistence).catch(() => {})
    throw err
  }
}

export function consumeSocialRedirect(config: GoogleConfig): Promise<RedirectResult | null> {
  if (pendingRedirectPromise) return pendingRedirectPromise
  const marker = readRedirectMarker()
  if (!marker) {
    clearRedirectMarker()
    return Promise.resolve(null)
  }
  const auth = getFirebaseAuth(config, true)
  pendingRedirectPromise = (async () => {
    try {
      const credential = await getRedirectResult(auth)
      if (!credential?.user) return null
      const idToken = await credential.user.getIdToken()
      return { provider: marker.provider, mode: marker.mode, idToken }
    } finally {
      clearRedirectMarker()
      await signOut(auth).catch(() => {})
      await setPersistence(auth, inMemoryPersistence).catch(() => {})
      pendingRedirectPromise = null
    }
  })()
  return pendingRedirectPromise
}
