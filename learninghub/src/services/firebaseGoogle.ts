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
let pendingRedirectProjectId: string | null = null
let settledRedirect: { projectId: string; result: RedirectResult } | null = null

function getFirebaseAuth(config: GoogleConfig, useSessionPersistence = false) {
  const name = `learninghub-${config.projectId}`
  const app = getApps().find(item => item.name === name) ?? initializeApp(config, name)
  // If a redirect return is pending, always initialize with session persistence so the singleton
  // is not locked to inMemoryPersistence before consumeSocialRedirect() runs.
  const needsSession = useSessionPersistence || hasPendingSocialRedirect()
  try {
    return initializeAuth(app, {
      persistence: needsSession ? browserSessionPersistence : inMemoryPersistence,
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
    clearRedirectMarker()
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

export function acknowledgeSocialRedirect(): void {
  settledRedirect = null
  clearRedirectMarker()
}

export function consumeSocialRedirect(config: GoogleConfig): Promise<RedirectResult | null> {
  if (settledRedirect && settledRedirect.projectId === config.projectId) {
    return Promise.resolve(settledRedirect.result)
  }
  if (pendingRedirectPromise && pendingRedirectProjectId === config.projectId) {
    return pendingRedirectPromise
  }
  const marker = readRedirectMarker()
  if (!marker) {
    clearRedirectMarker()
    return Promise.resolve(null)
  }
  const auth = getFirebaseAuth(config, true)
  pendingRedirectProjectId = config.projectId
  pendingRedirectPromise = (async () => {
    try {
      await setPersistence(auth, browserSessionPersistence).catch(() => {})
      const credential = await getRedirectResult(auth)
      if (!credential?.user) {
        clearRedirectMarker()
        return null
      }
      const actualProvider: FirebaseProviderId =
        credential.providerId === 'google.com' ||
        credential.providerId === 'github.com' ||
        credential.providerId === 'microsoft.com'
          ? credential.providerId
          : marker.provider
      const idToken = await credential.user.getIdToken()
      const result: RedirectResult = { provider: actualProvider, mode: marker.mode, idToken }
      // Retain settled result until explicitly acknowledged so React StrictMode remounts do not drop it.
      settledRedirect = { projectId: config.projectId, result }
      return result
    } catch (err) {
      clearRedirectMarker()
      throw err
    } finally {
      await signOut(auth).catch(() => {})
      await setPersistence(auth, inMemoryPersistence).catch(() => {})
      pendingRedirectPromise = null
      pendingRedirectProjectId = null
    }
  })()
  return pendingRedirectPromise
}
