import { describe, it, vi, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '../test/test-utils'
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
})
