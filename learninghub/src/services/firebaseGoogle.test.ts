import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockAuth = { app: { name: 'learninghub-proj-spark' } }
const mockInitializeApp = vi.hoisted(() => vi.fn(() => ({ name: 'learninghub-proj-spark' })))
const mockGetApps = vi.hoisted(() => vi.fn(() => [] as Array<{ name: string }>))
const mockInitializeAuth = vi.hoisted(() => vi.fn(() => mockAuth))
const mockGetAuth = vi.hoisted(() => vi.fn(() => mockAuth))
const mockSetPersistence = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const mockGetRedirectResult = vi.hoisted(() => vi.fn())
const mockSignOut = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const mockSignInWithPopup = vi.hoisted(() => vi.fn())
const mockSignInWithRedirect = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))

vi.mock('firebase/app', () => ({
  getApps: mockGetApps,
  initializeApp: mockInitializeApp,
}))

vi.mock('firebase/auth', () => ({
  GithubAuthProvider: class {
    setCustomParameters = vi.fn()
  },
  GoogleAuthProvider: class {
    setCustomParameters = vi.fn()
  },
  OAuthProvider: class {
    constructor(public providerId: string) {}
    setCustomParameters = vi.fn()
  },
  browserPopupRedirectResolver: { name: 'resolver' },
  browserSessionPersistence: { type: 'SESSION' },
  inMemoryPersistence: { type: 'NONE' },
  getAuth: mockGetAuth,
  getRedirectResult: mockGetRedirectResult,
  initializeAuth: mockInitializeAuth,
  setPersistence: mockSetPersistence,
  signInWithPopup: mockSignInWithPopup,
  signInWithRedirect: mockSignInWithRedirect,
  signOut: mockSignOut,
}))

import {
  acknowledgeSocialRedirect,
  consumeSocialRedirect,
  hasPendingSocialRedirect,
  peekPendingSocialRedirectProvider,
  socialPopup,
} from './firebaseGoogle'

const CONFIG = {
  projectId: 'proj-spark',
  apiKey: 'AIza' + 'a'.repeat(35),
  appId: '1:123:web:abcdef',
  authDomain: 'proj-spark.firebaseapp.com',
}

describe('firebaseGoogle redirect & persistence safety', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    sessionStorage.clear()
    acknowledgeSocialRedirect()
    mockGetApps.mockReturnValue([])
    mockInitializeApp.mockReturnValue({ name: 'learninghub-proj-spark' })
    mockInitializeAuth.mockReturnValue(mockAuth)
    mockGetAuth.mockReturnValue(mockAuth)
    mockSetPersistence.mockResolvedValue(undefined)
    mockSignOut.mockResolvedValue(undefined)
    mockSignInWithRedirect.mockResolvedValue(undefined)
  })

  it('rejects expired, future-dated, corrupt, or invalid redirect markers and clears storage', () => {
    sessionStorage.setItem(
      'lh_fb_redirect',
      JSON.stringify({ provider: 'google.com', mode: 'login', ts: Date.now() - 11 * 60_000 })
    )
    expect(hasPendingSocialRedirect()).toBe(false)
    expect(sessionStorage.getItem('lh_fb_redirect')).toBeNull()

    sessionStorage.setItem(
      'lh_fb_redirect',
      JSON.stringify({ provider: 'google.com', mode: 'login', ts: Date.now() + 31_000 })
    )
    expect(hasPendingSocialRedirect()).toBe(false)
    expect(sessionStorage.getItem('lh_fb_redirect')).toBeNull()

    sessionStorage.setItem(
      'lh_fb_redirect',
      JSON.stringify({ provider: 'password', mode: 'login', ts: Date.now() })
    )
    expect(hasPendingSocialRedirect()).toBe(false)
    expect(sessionStorage.getItem('lh_fb_redirect')).toBeNull()

    sessionStorage.setItem('lh_fb_redirect', '{not-json')
    expect(hasPendingSocialRedirect()).toBe(false)
    expect(sessionStorage.getItem('lh_fb_redirect')).toBeNull()

    sessionStorage.setItem(
      'lh_fb_redirect',
      JSON.stringify({ provider: 'github.com', mode: 'link', ts: Date.now() })
    )
    expect(hasPendingSocialRedirect()).toBe(true)
    expect(peekPendingSocialRedirectProvider()).toBe('github.com')
  })

  it('uses inMemoryPersistence for socialPopup when no redirect is pending and signs out afterward', async () => {
    mockSignInWithPopup.mockResolvedValueOnce({
      user: { getIdToken: vi.fn().mockResolvedValue('tok-popup-1') },
    })

    const runPopup = socialPopup(CONFIG, 'google.com')
    expect(mockInitializeAuth).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ persistence: { type: 'NONE' } })
    )
    expect(await runPopup()).toBe('tok-popup-1')
    expect(mockSignInWithPopup).toHaveBeenCalledTimes(1)
    expect(mockSignOut).toHaveBeenCalledTimes(1)
  })

  it('uses session persistence when redirect is pending, retains settled token across remounts, and prefers credential.providerId', async () => {
    sessionStorage.setItem(
      'lh_fb_redirect',
      JSON.stringify({ provider: 'google.com', mode: 'login', ts: Date.now() })
    )
    const callOrder: string[] = []
    mockSetPersistence.mockImplementation(async () => {
      callOrder.push('setPersistence')
    })
    mockGetRedirectResult.mockImplementation(async () => {
      callOrder.push('getRedirectResult')
      return {
        providerId: 'github.com',
        user: { getIdToken: vi.fn().mockResolvedValue('tok-gh-1') },
      }
    })

    // Even if socialPopup runs first, pending redirect keeps browserSessionPersistence.
    socialPopup(CONFIG, 'google.com')
    expect(mockInitializeAuth).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ persistence: { type: 'SESSION' } })
    )

    const first = await consumeSocialRedirect(CONFIG)
    expect(callOrder).toEqual(['setPersistence', 'getRedirectResult', 'setPersistence'])
    expect(mockSetPersistence).toHaveBeenNthCalledWith(1, mockAuth, { type: 'SESSION' })
    expect(mockSetPersistence).toHaveBeenNthCalledWith(2, mockAuth, { type: 'NONE' })
    expect(mockSignOut).toHaveBeenCalledTimes(1)
    expect(first).toEqual({ provider: 'github.com', mode: 'login', idToken: 'tok-gh-1' })

    // Simulated StrictMode remount before acknowledge receives the retained result without re-calling Firebase.
    const second = await consumeSocialRedirect(CONFIG)
    expect(second).toEqual(first)
    expect(mockGetRedirectResult).toHaveBeenCalledTimes(1)

    acknowledgeSocialRedirect()
    expect(hasPendingSocialRedirect()).toBe(false)
    expect(await consumeSocialRedirect(CONFIG)).toBeNull()
  })

  it('clears marker when redirect result is null or throws', async () => {
    sessionStorage.setItem(
      'lh_fb_redirect',
      JSON.stringify({ provider: 'microsoft.com', mode: 'login', ts: Date.now() })
    )
    mockGetRedirectResult.mockResolvedValueOnce(null)
    expect(await consumeSocialRedirect(CONFIG)).toBeNull()
    expect(hasPendingSocialRedirect()).toBe(false)

    sessionStorage.setItem(
      'lh_fb_redirect',
      JSON.stringify({ provider: 'google.com', mode: 'login', ts: Date.now() })
    )
    mockGetRedirectResult.mockRejectedValueOnce(new Error('network'))
    await expect(consumeSocialRedirect(CONFIG)).rejects.toThrow('network')
    expect(hasPendingSocialRedirect()).toBe(false)
  })
})
