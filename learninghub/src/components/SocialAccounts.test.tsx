import { StrictMode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { fetchApi } from '../utils/api'
import { captureSocialReturn, takeSocialReturn } from '../services/socialSignIn'
import { SocialAccounts } from './SocialAccounts'

vi.mock('../utils/api', () => ({ fetchApi: vi.fn() }))
const api = vi.mocked(fetchApi)
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <StrictMode>
    <MemoryRouter>{children}</MemoryRouter>
  </StrictMode>
)
function callback(query: string) {
  sessionStorage.setItem(
    'learninghub.social',
    JSON.stringify({
      provider: 'github',
      state: 'expected',
      link: false,
      from: { pathname: '/library', search: '?lesson=2' },
    })
  )
  history.replaceState({}, '', `/auth/callback/github?${query}`)
  captureSocialReturn()
}

afterEach(() => {
  history.replaceState({}, '', '/')
  sessionStorage.removeItem('learninghub.social')
  takeSocialReturn(false)
  vi.resetAllMocks()
})

it('only shows configured providers and allows retry after a failed request', async () => {
  api.mockImplementation(async path => {
    if (path === '/auth/social/providers') return { data: { providers: ['google'] } }
    throw new Error('Temporary failure')
  })
  render(<SocialAccounts onLogin={vi.fn()} />, { wrapper })
  const button = await screen.findByRole('button', { name: 'Continue with Google' })
  expect(screen.queryByRole('button', { name: /GitHub/ })).toBeNull()
  fireEvent.click(button)
  expect(await screen.findByRole('alert')).toHaveTextContent('Temporary failure')
  expect(button).toBeEnabled()
})
it('removes query data, preserves the protected destination and passes MFA to LearningHub exactly once', async () => {
  callback('code=fixture&state=expected')
  expect(location.pathname + location.search).toBe('/auth')
  expect(history.state.usr.from).toEqual({ pathname: '/library', search: '?lesson=2' })
  expect(sessionStorage.getItem('learninghub.social')).toBeNull()
  const mfa = { mfaRequired: true, mfaSessionToken: 'challenge' }
  api.mockImplementation(async path => ({
    data: path === '/auth/social/login' ? mfa : { providers: [] },
  }))
  const login = vi.fn()
  render(<SocialAccounts onLogin={login} />, { wrapper })
  await waitFor(() => expect(login).toHaveBeenCalledWith(mfa))
  expect(api.mock.calls.filter(([path]) => path === '/auth/social/login')).toHaveLength(1)
})
it.each(['state=unexpected&code=secret', 'state=expected&error=access_denied'])(
  'does not submit a cancelled or mismatched callback %s',
  async query => {
    callback(query)
    api.mockResolvedValue({ data: { providers: [] } })
    render(<SocialAccounts onLogin={vi.fn()} />, { wrapper })
    expect(await screen.findByRole('alert')).toHaveTextContent('cancelled or expired')
    expect(api.mock.calls.some(([path]) => path === '/auth/social/login')).toBe(false)
  }
)
it('requires confirmation to disconnect an account even when that provider is disabled', async () => {
  api.mockResolvedValue({ data: { providers: [], linked: ['github'] } })
  render(<SocialAccounts />, { wrapper })
  fireEvent.click(await screen.findByRole('button', { name: 'Disconnect GitHub' }))
  const password = screen.getByLabelText('Confirm current password')
  expect(password).toBeRequired()
  fireEvent.change(password, { target: { value: 'example' } })
  fireEvent.click(screen.getByRole('button', { name: 'Confirm disconnect from GitHub' }))
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('GitHub disconnected'))
  expect(api).toHaveBeenCalledWith('/auth/social/remove', {
    method: 'POST',
    body: JSON.stringify({ provider: 'github', currentPassword: 'example' }),
  })
})
