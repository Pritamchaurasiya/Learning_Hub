import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { GoogleSignIn } from './GoogleSignIn'
import { fetchApi } from '../utils/api'

const popup = vi.hoisted(() => vi.fn())
const socialPopupSpy = vi.hoisted(() => vi.fn())
const redirect = vi.hoisted(() => vi.fn())
const hasPending = vi.hoisted(() => vi.fn(() => false))
const peekProvider = vi.hoisted(() => vi.fn(() => null as string | null))
const consume = vi.hoisted(() => vi.fn())
vi.mock('../utils/api', () => ({ fetchApi: vi.fn() }))
vi.mock('../services/firebaseGoogle', () => ({
  googlePopup: () => popup,
  socialPopup: (cfg: unknown, provider: string) => {
    socialPopupSpy(cfg, provider)
    return popup
  },
  socialRedirect: redirect,
  hasPendingSocialRedirect: hasPending,
  peekPendingSocialRedirectProvider: peekProvider,
  consumeSocialRedirect: consume,
}))

describe('GoogleSignIn (multi-provider Firebase Spark)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    hasPending.mockReturnValue(false)
    vi.mocked(fetchApi).mockResolvedValueOnce({ data: { config: { projectId: 'student-test' } } })
    popup.mockResolvedValue('temporary-test-id')
  })

  it('recovers from a temporary configuration failure without reloading the page', async () => {
    vi.mocked(fetchApi)
      .mockReset()
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce({ data: { config: { projectId: 'student-test' } } })
    render(<GoogleSignIn onLogin={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retry social sign-in' }))
    expect(await screen.findByRole('button', { name: /Google/i })).toBeEnabled()
  })

  it('exchanges the Firebase token and delegates MFA to the existing login page', async () => {
    const login = vi.fn()
    const challenge = { mfaRequired: true, mfaSessionToken: 'test-challenge' }
    vi.mocked(fetchApi).mockResolvedValueOnce({ data: challenge })
    render(<GoogleSignIn onLogin={login} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue with Google' }))
    await waitFor(() => expect(login).toHaveBeenCalledWith(challenge))
    expect(fetchApi).toHaveBeenLastCalledWith('/auth/firebase/google', {
      method: 'POST',
      body: JSON.stringify({ idToken: 'temporary-test-id' }),
    })
  })

  it('renders enabled Spark providers and routes GitHub/Microsoft through /auth/firebase/login', async () => {
    vi.mocked(fetchApi).mockReset()
    vi.mocked(fetchApi)
      .mockResolvedValueOnce({
        data: {
          config: {
            projectId: 'student-test',
            providers: ['google.com', 'github.com', 'microsoft.com'],
          },
        },
      })
      .mockResolvedValueOnce({ data: { user: { id: 'u1' } } })
    const login = vi.fn()
    render(<GoogleSignIn onLogin={login} />)

    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Continue with Microsoft' })).toBeEnabled()
    expect(socialPopupSpy).toHaveBeenCalledWith(expect.anything(), 'github.com')
    expect(socialPopupSpy).toHaveBeenCalledWith(expect.anything(), 'microsoft.com')
    fireEvent.click(screen.getByRole('button', { name: 'Continue with GitHub' }))

    await waitFor(() => expect(login).toHaveBeenCalledWith({ user: { id: 'u1' } }))
    expect(fetchApi).toHaveBeenLastCalledWith('/auth/firebase/login', {
      method: 'POST',
      body: JSON.stringify({ idToken: 'temporary-test-id' }),
    })
  })

  it('requests explicit linking from settings', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({ data: { linked: true } })
    render(<GoogleSignIn />)
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Google account' }))
    expect(await screen.findByRole('status')).toHaveTextContent('connected')
    expect(fetchApi).toHaveBeenLastCalledWith('/auth/firebase/link', expect.anything())
  })

  it('offers redirect fallback when the browser blocks the popup', async () => {
    popup.mockRejectedValueOnce({ code: 'auth/popup-blocked' })
    redirect.mockResolvedValueOnce(undefined)
    render(<GoogleSignIn onLogin={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue with Google' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Allow pop-ups')
    const redirectBtn = screen.getByRole('button', {
      name: 'Continue with Google via redirect instead',
    })
    fireEvent.click(redirectBtn)
    await waitFor(() =>
      expect(redirect).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: 'student-test' }),
        'google.com',
        'login'
      )
    )
    expect(fetchApi).toHaveBeenCalledTimes(1)
  })

  it('shows a clear message when an account exists with another sign-in method', async () => {
    popup.mockRejectedValueOnce({ code: 'auth/account-exists-with-different-credential' })
    render(<GoogleSignIn onLogin={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue with Google' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('different sign-in method')
  })

  it('ignores redirect results whose mode does not match the current screen', async () => {
    hasPending.mockReturnValue(true)
    peekProvider.mockReturnValue('github.com')
    consume.mockResolvedValueOnce({
      provider: 'github.com',
      mode: 'link',
      idToken: 'redirect-token',
    })
    render(<GoogleSignIn onLogin={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Account Settings')
    expect(fetchApi).toHaveBeenCalledTimes(1)
  })

  it('shows connected status without loading Firebase when already linked', async () => {
    const { rerender } = render(<GoogleSignIn isLinked={true} />)
    expect(screen.getByRole('status')).toHaveTextContent(
      'Social sign-in is connected to this account.'
    )
    expect(fetchApi).not.toHaveBeenCalled()

    vi.mocked(fetchApi).mockResolvedValueOnce({ data: { config: { projectId: 'student-test' } } })
    rerender(<GoogleSignIn isLinked={false} />)
    expect(await screen.findByRole('button', { name: 'Connect Google account' })).toBeEnabled()
  })

  it('calls onLinked after a successful Settings link', async () => {
    const onLinked = vi.fn()
    vi.mocked(fetchApi).mockResolvedValueOnce({ data: { linked: true } })
    render(<GoogleSignIn onLinked={onLinked} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Google account' }))
    expect(await screen.findByRole('status')).toHaveTextContent('connected')
    expect(onLinked).toHaveBeenCalledTimes(1)
  })
})
