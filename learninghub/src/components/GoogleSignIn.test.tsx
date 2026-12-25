import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { GoogleSignIn } from './GoogleSignIn'
import { fetchApi } from '../utils/api'

const popup = vi.hoisted(() => vi.fn())
vi.mock('../utils/api', () => ({ fetchApi: vi.fn() }))
vi.mock('../services/firebaseGoogle', () => ({ googlePopup: () => popup }))

describe('GoogleSignIn', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(fetchApi).mockResolvedValueOnce({ data: { config: { projectId: 'student-test' } } })
    popup.mockResolvedValue('temporary-test-id')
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

  it('requests explicit linking from settings', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({ data: { linked: true } })
    render(<GoogleSignIn />)
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Google account' }))
    expect(await screen.findByRole('status')).toHaveTextContent('connected')
    expect(fetchApi).toHaveBeenLastCalledWith('/auth/firebase/link', expect.anything())
  })

  it('allows a retry if the browser blocks the popup', async () => {
    popup.mockRejectedValueOnce({ code: 'auth/popup-blocked' })
    render(<GoogleSignIn onLogin={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Allow pop-ups')
    expect(screen.getByRole('button')).toBeEnabled()
    expect(fetchApi).toHaveBeenCalledTimes(1)
  })

  it('shows connected status without loading Firebase when already linked', async () => {
    const { rerender } = render(<GoogleSignIn isLinked={true} />)
    expect(screen.getByRole('status')).toHaveTextContent('Google is connected to this account.')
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
