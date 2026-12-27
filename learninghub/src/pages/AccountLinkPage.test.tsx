import { describe, it, vi, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '../test/test-utils'
import AccountLinkPage from './AccountLinkPage'
import { fetchApi } from '../utils/api'

vi.mock('../utils/api', () => ({ fetchApi: vi.fn() }))

describe('Account recovery', () => {
  beforeEach(() => {
    vi.mocked(fetchApi).mockReset().mockResolvedValue({ status: 'success' })
  })

  it('waits for confirmation and removes the verification token from the address', async () => {
    const token = 'a'.repeat(64)
    render(<AccountLinkPage />, { route: '/verify-email#token=' + token })
    expect(location.hash).toBe('')
    expect(vi.mocked(fetchApi).mock.calls.some(([url]) => url.startsWith('/auth/'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }))
    expect(await screen.findByRole('status')).toHaveTextContent('verified')
    expect(fetchApi).toHaveBeenCalledWith('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
  })

  it('accepts a grouped key only after both passwords match', async () => {
    render(<AccountLinkPage />, { route: '/forgot-password' })
    const password = 'Sideways!9'
    fireEvent.change(screen.getByLabelText('Recovery key'), {
      target: { value: Array(8).fill('aabb').join('-') },
    })
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: password } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'Mismatch!9' },
    })
    const submit = screen.getByRole('button', { name: 'Reset password' })
    fireEvent.click(submit)
    expect(vi.mocked(fetchApi).mock.calls.some(([url]) => url.startsWith('/auth/'))).toBe(false)
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: password } })
    fireEvent.click(submit)
    expect(await screen.findByRole('status')).toHaveTextContent('Password updated')
    expect(fetchApi).toHaveBeenCalledWith('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token: 'aabb'.repeat(8), newPassword: password }),
    })
  })

  it('rejects common password patterns during recovery key reset', async () => {
    render(<AccountLinkPage />, { route: '/forgot-password' })
    fireEvent.change(screen.getByLabelText('Recovery key'), {
      target: { value: 'a1b2-c3d4-e5f6-0718-99aa-bbcc-ddee-ff00' },
    })
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'Password@123!' },
    })
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'Password@123!' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Avoid common words/i)
    expect(fetchApi).not.toHaveBeenCalled()
  })

  it('accepts slash/tilde symbols matching backend rules and shows Sign In Now CTA', async () => {
    render(<AccountLinkPage />, { route: '/forgot-password' })
    fireEvent.click(screen.getByRole('button', { name: 'Show recovery key' }))
    expect(screen.getByLabelText('Recovery key')).toHaveAttribute('type', 'text')

    fireEvent.change(screen.getByLabelText('Recovery key'), {
      target: { value: 'a1b2-c3d4-e5f6-0718-99aa-bbcc-ddee-ff00' },
    })
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'Strong/Pass~99' },
    })
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'Strong/Pass~99' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }))

    await waitFor(() =>
      expect(fetchApi).toHaveBeenCalledWith('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          token: 'a1b2c3d4e5f6071899aabbccddeeff00',
          newPassword: 'Strong/Pass~99',
        }),
      })
    )
    expect(await screen.findByRole('status')).toHaveTextContent(/Password updated/i)
    expect(screen.getByRole('link', { name: 'Sign In Now' })).toHaveAttribute('href', '/auth')
  })
})
