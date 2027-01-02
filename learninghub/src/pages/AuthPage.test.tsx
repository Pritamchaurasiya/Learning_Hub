import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { render } from '../test/test-utils'
import AuthPage from './AuthPage'
import * as apiModule from '../utils/api'
import { useStore } from '../stores/useStore'

vi.mock('../utils/api', () => ({
  fetchApi: vi.fn(),
  clearTokens: vi.fn(),
  setAccessToken: vi.fn(),
  setRefreshToken: vi.fn(),
  getAccessToken: vi.fn(),
  getRefreshToken: vi.fn(),
}))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useLocation: () => ({ pathname: '/auth', search: '', state: null }),
  }
})

describe('AuthPage Component & MFA Challenge Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(apiModule.fetchApi).mockImplementation(async (url: string) => {
      if (url === '/exam-content/countries') {
        return { data: [] }
      }
      return { data: null }
    })
    useStore.setState({
      toasts: [],
      auth: {
        isAuthenticated: false,
        user: null,
        isHydrated: true,
      },
    })
  })

  it('renders login form with email and password fields', async () => {
    render(<AuthPage />)

    expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Enter your password/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument()
  })

  it('submits autofilled values even without change events', () => {
    render(<AuthPage />)
    const email = screen.getByLabelText<HTMLInputElement>(/Email Address/i)
    email.value = 'Student@Example.org'
    screen.getByPlaceholderText<HTMLInputElement>(/Enter your password/i).value = ' Real secret '
    fireEvent.submit(email.form!)
    expect(apiModule.fetchApi).toHaveBeenCalledWith('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'student@example.org', password: ' Real secret ' }),
    })
  })

  it('carries only the autofilled email into password recovery', () => {
    render(<AuthPage />)
    const email = screen.getByLabelText<HTMLInputElement>(/Email Address/i)
    expect(email).toHaveAttribute('autocomplete', 'username')
    email.value = 'autofill@example.org'
    screen.getByPlaceholderText<HTMLInputElement>(/Enter your password/i).value = 'secret'
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))
    expect(mockNavigate).toHaveBeenCalledWith('/forgot-password', {
      state: { email: 'autofill@example.org' },
    })
  })

  it('only shows the Caps Lock warning while entering a hidden password', () => {
    render(<AuthPage />)
    const password = screen.getByPlaceholderText(/Enter your password/i)
    fireEvent.keyDown(password, { key: 'A', modifierCapsLock: true })
    expect(screen.getByText('Caps Lock is on')).toBeInTheDocument()
    fireEvent.blur(password)
    expect(screen.queryByText('Caps Lock is on')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    fireEvent.keyDown(password, { key: 'A', modifierCapsLock: true })
    expect(screen.queryByText('Caps Lock is on')).not.toBeInTheDocument()
  })

  it('masks both signup fields when the page is hidden without losing input', async () => {
    render(<AuthPage />)
    fireEvent.click(screen.getByRole('tab', { name: 'Create Account' }))
    const password = await screen.findByPlaceholderText('Min 8 characters')
    const confirmation = screen.getByPlaceholderText('Re-enter your password')
    for (const input of [password, confirmation]) {
      fireEvent.change(input, { target: { value: 'NewPhrase4!' } })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show confirm password' }))
    expect(password).toHaveAttribute('type', 'text')
    expect(confirmation).toHaveAttribute('type', 'text')
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    try {
      fireEvent(document, new Event('visibilitychange'))
    } finally {
      hidden.mockRestore()
    }
    for (const input of [password, confirmation]) {
      expect(input).toHaveAttribute('type', 'password')
      expect(input).toHaveValue('NewPhrase4!')
    }
  })

  it('keeps password sign-in available without loading Firebase', () => {
    render(<AuthPage />)
    expect(screen.getByPlaceholderText(/Enter your password/i)).toBeEnabled()
    expect(
      vi.mocked(apiModule.fetchApi).mock.calls.some(([path]) => path.startsWith('/auth/firebase'))
    ).toBe(false)
  })

  it('handles standard authentication without MFA', async () => {
    vi.mocked(apiModule.fetchApi).mockImplementation(async (url: string) => {
      if (url === '/exam-content/countries') return { data: [] }
      if (url === '/auth/login') {
        return {
          data: {
            user: {
              id: 'usr-123',
              email: 'student@learninghub.com',
              username: 'student',
              role: 'STUDENT',
              xp: 100,
              level: 1,
              streak: 1,
            },
            tokens: {
              accessToken: 'access-token-xyz',
              refreshToken: 'refresh-token-xyz',
            },
          },
        }
      }
      return { data: null }
    })

    render(<AuthPage />)

    const emailInput = screen.getByLabelText(/Email Address/i)
    const passwordInput = screen.getByPlaceholderText(/Enter your password/i)

    fireEvent.change(emailInput, { target: { value: 'student@learninghub.com' } })
    fireEvent.change(passwordInput, { target: { value: 'Student@123!' } })

    const submitBtn = screen.getByRole('button', { name: /Sign In/i })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(apiModule.fetchApi).toHaveBeenCalledWith('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: 'student@learninghub.com',
          password: 'Student@123!',
        }),
      })
      expect(useStore.getState().auth.isAuthenticated).toBe(true)
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true })
    })
  })

  it('transitions to MFA challenge when server responds with mfaRequired', async () => {
    vi.mocked(apiModule.fetchApi).mockImplementation(async (url: string) => {
      if (url === '/exam-content/countries') return { data: [] }
      if (url === '/auth/login') {
        return {
          data: {
            mfaRequired: true,
            mfaSessionToken: 'session-jwt-token-456',
          },
        }
      }
      return { data: null }
    })

    render(<AuthPage />)

    const emailInput = screen.getByLabelText(/Email Address/i)
    const passwordInput = screen.getByPlaceholderText(/Enter your password/i)

    fireEvent.change(emailInput, { target: { value: 'mfa.user@learninghub.com' } })
    fireEvent.change(passwordInput, { target: { value: 'Password@123!' } })

    const submitBtn = screen.getByRole('button', { name: /Sign In/i })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(screen.getByText('Two-Factor Verification')).toBeInTheDocument()
      expect(screen.getByTestId('auth-mfa-code')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Verify & Continue/i })).toBeInTheDocument()
    })
  })

  it('submits MFA 6-digit code to /auth/mfa/verify-login and completes authentication', async () => {
    vi.mocked(apiModule.fetchApi).mockImplementation(async (url: string) => {
      if (url === '/exam-content/countries') return { data: [] }
      if (url === '/auth/login') {
        return {
          data: {
            mfaRequired: true,
            mfaSessionToken: 'session-jwt-token-456',
          },
        }
      }
      if (url === '/auth/mfa/verify-login') {
        return {
          data: {
            user: {
              id: 'usr-mfa',
              email: 'mfa.user@learninghub.com',
              username: 'mfa_user',
              role: 'STUDENT',
              xp: 500,
              level: 2,
              streak: 3,
              mfaEnabled: true,
            },
            tokens: {
              accessToken: 'mfa-verified-token',
              refreshToken: 'mfa-refresh-token',
            },
          },
        }
      }
      return { data: null }
    })

    render(<AuthPage />)

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'mfa.user@learninghub.com' },
    })
    fireEvent.change(screen.getByPlaceholderText(/Enter your password/i), {
      target: { value: 'Password@123!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }))

    await waitFor(() => {
      expect(screen.getByTestId('auth-mfa-code')).toBeInTheDocument()
    })

    const mfaInput = screen.getByTestId('auth-mfa-code')
    fireEvent.change(mfaInput, { target: { value: '654321' } })

    const verifyBtn = screen.getByRole('button', { name: /Verify & Continue/i })
    expect(verifyBtn).not.toBeDisabled()
    fireEvent.click(verifyBtn)

    await waitFor(() => {
      expect(apiModule.fetchApi).toHaveBeenCalledWith('/auth/mfa/verify-login', {
        method: 'POST',
        body: JSON.stringify({
          mfaSessionToken: 'session-jwt-token-456',
          token: '654321',
        }),
      })
      expect(useStore.getState().auth.isAuthenticated).toBe(true)
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true })
    })
  })

  it('selects a rejected MFA code for retry and clears the password on return', async () => {
    vi.mocked(apiModule.fetchApi).mockImplementation(async (url: string) => {
      if (url === '/exam-content/countries') return { data: [] }
      if (url === '/auth/login') {
        return {
          data: {
            mfaRequired: true,
            mfaSessionToken: 'session-jwt-token-456',
          },
        }
      }
      return { data: null }
    })

    render(<AuthPage />)

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'mfa.user@learninghub.com' },
    })
    fireEvent.change(screen.getByPlaceholderText(/Enter your password/i), {
      target: { value: 'Password@123!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }))

    await waitFor(() => {
      expect(screen.getByText('Two-Factor Verification')).toBeInTheDocument()
    })

    const code = screen.getByTestId<HTMLInputElement>('auth-mfa-code')
    fireEvent.change(code, { target: { value: '123 456' } })
    expect(code).toHaveValue('123456')
    vi.mocked(apiModule.fetchApi).mockRejectedValueOnce(new Error('Code expired'))
    fireEvent.click(screen.getByRole('button', { name: 'Verify & Continue' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Code expired')
    expect(code).toHaveFocus()
    expect([code.selectionStart, code.selectionEnd]).toEqual([0, 6])
    fireEvent.change(code, { target: { value: '123457' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    const cancelBtn = screen.getByRole('button', { name: /Cancel & Back to Login/i })
    fireEvent.click(cancelBtn)

    await waitFor(() => {
      expect(screen.getByLabelText(/Email Address/i)).toHaveValue('mfa.user@learninghub.com')
      expect(screen.getByPlaceholderText(/Enter your password/i)).toHaveValue('')
    })
  })

  it('handles 1-Click Instant Student demo login with remote endpoint', async () => {
    vi.mocked(apiModule.fetchApi).mockImplementation(async (url: string) => {
      if (url === '/exam-content/countries') return { data: [] }
      if (url === '/auth/demo-login') {
        return {
          data: {
            user: {
              id: 'demo-student-id',
              email: 'student@learninghub.com',
              username: 'student',
              role: 'STUDENT',
              xp: 1250,
              level: 5,
              streak: 7,
              lastActive: new Date().toISOString(),
            },
            tokens: {
              accessToken: 'instant-demo-access-token',
              refreshToken: 'instant-demo-refresh-token',
            },
          },
        }
      }
      return { data: null }
    })

    render(<AuthPage />)

    const instantStudentBtn = screen.getByRole('button', { name: /Instant Student/i })
    fireEvent.click(instantStudentBtn)

    await waitFor(() => {
      expect(apiModule.fetchApi).toHaveBeenCalledWith('/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ role: 'STUDENT' }),
      })
      expect(useStore.getState().auth.isAuthenticated).toBe(true)
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true })
    })
  })

  it.each(['Student', 'Admin'])(
    'keeps the visitor signed out when Instant %s fails',
    async role => {
      vi.mocked(apiModule.fetchApi).mockRejectedValue(new Error('Failed to fetch'))
      render(<AuthPage />)
      fireEvent.click(screen.getByRole('button', { name: new RegExp('Instant ' + role) }))
      await waitFor(() => {
        expect(useStore.getState().toasts).toContainEqual(
          expect.objectContaining({
            type: 'error',
            message: expect.stringContaining('Demo sign-in is unavailable'),
          })
        )
      })
      expect(useStore.getState().auth.isAuthenticated).toBe(false)
      expect(useStore.getState().auth.user).toBeNull()
      expect(mockNavigate).not.toHaveBeenCalled()
    }
  )

  it.each(['Failed to fetch', 'Server error. Please try again later.'])(
    'offers a public route when login fails with %s',
    async message => {
      vi.mocked(apiModule.fetchApi).mockRejectedValue(new Error(message))
      render(<AuthPage />)
      fireEvent.change(screen.getByLabelText(/Email Address/i), {
        target: { value: 'visitor@example.org' },
      })
      fireEvent.change(screen.getByPlaceholderText(/Enter your password/i), {
        target: { value: 'test' },
      })
      fireEvent.click(screen.getByRole('button', { name: /Sign In/i }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /Sign-in is temporarily unavailable/
      )
      expect(screen.getByRole('link', { name: /Guest Practice/i })).toHaveAttribute(
        'href',
        '/practice'
      )
      expect(screen.getByRole('link', { name: /Offline AI Tutor/i })).toHaveAttribute(
        'href',
        '/ai-tutor?local=1'
      )
      expect(useStore.getState().auth.isAuthenticated).toBe(false)
      expect(mockNavigate).not.toHaveBeenCalled()
    }
  )

  it('switches to signup via mode tab, toggles confirm password, and accepts ~ as a special character', async () => {
    vi.mocked(apiModule.fetchApi).mockImplementation(async (url: string) => {
      if (url === '/auth/register') {
        return {
          data: {
            user: {
              id: 'usr-new',
              email: 'newlearner@example.com',
              username: 'newlearner',
              role: 'STUDENT',
              xp: 0,
              level: 1,
              streak: 0,
            },
          },
        }
      }
      return { data: null }
    })

    render(<AuthPage />)

    const signupTab = screen.getByRole('tab', { name: /Create Account/i })
    fireEvent.click(signupTab)
    expect(signupTab).toHaveAttribute('aria-selected', 'true')

    const passwordInput = await screen.findByPlaceholderText(/Min 8 characters/i)
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'newlearner@example.com' },
    })
    fireEvent.change(passwordInput, {
      target: { value: 'StudyPass9~' },
    })
    const confirmInput = screen.getByPlaceholderText(/Re-enter your password/i)
    expect(confirmInput).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: /Show confirm password/i }))
    expect(confirmInput).toHaveAttribute('type', 'text')
    fireEvent.change(confirmInput, { target: { value: 'StudyPass9~' } })
    expect(screen.getByText('Passwords match')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }))

    await waitFor(() => {
      expect(apiModule.fetchApi).toHaveBeenCalledWith('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: 'newlearner@example.com',
          password: 'StudyPass9~',
        }),
      })
      expect(useStore.getState().auth.isAuthenticated).toBe(true)
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true })
    })
  })

  it('suggests a matching password without a checklist and preserves it for submission', async () => {
    render(<AuthPage />)
    fireEvent.click(screen.getByRole('tab', { name: 'Create Account' }))
    const password = await screen.findByPlaceholderText<HTMLInputElement>('Min 8 characters')
    const email = screen.getByLabelText<HTMLInputElement>('Email Address')
    fireEvent.change(email, { target: { value: 'new@example.org' } })
    expect(screen.queryByRole('meter')).toBeNull()
    expect(screen.queryByText(/Upper & lower|No common words|8\+ chars/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest strong password' }))
    expect(password.value.length).toBeGreaterThanOrEqual(20)
    expect(screen.getByPlaceholderText('Re-enter your password')).toHaveValue(password.value)
    fireEvent.submit(email.form!)
    expect(apiModule.fetchApi).toHaveBeenCalledWith('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email: email.value, password: password.value }),
    })
  })

  async function submitConflictingSignup(error: Error) {
    vi.mocked(apiModule.fetchApi).mockImplementation(async (url: string) => {
      if (url === '/auth/register') throw error
      return { data: null }
    })
    render(<AuthPage />)
    fireEvent.click(screen.getByRole('tab', { name: /Create Account/i }))
    const password = await screen.findByPlaceholderText(/Min 8 characters/i)
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'Returning@Example.org' },
    })
    fireEvent.change(password, { target: { value: 'StudyPass9~' } })
    fireEvent.change(screen.getByPlaceholderText(/Re-enter your password/i), {
      target: { value: 'StudyPass9~' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }))
  }

  it('recovers an existing signup without replaying credentials or losing the reset email', async () => {
    await submitConflictingSignup(
      Object.assign(new Error('Conflict'), { code: 'REGISTRATION_CONFLICT' })
    )
    await waitFor(() => expect(screen.getByText(/You may already have an account/)).toBeVisible())
    const password = await screen.findByPlaceholderText('Enter your password')
    expect(password).toHaveValue('')
    expect(screen.getByLabelText(/Email Address/i)).toHaveValue('returning@example.org')
    expect(screen.queryByPlaceholderText(/Re-enter your password/i)).not.toBeInTheDocument()
    expect(mockNavigate).toHaveBeenLastCalledWith(
      { pathname: '/auth', search: 'mode=login' },
      { replace: true, state: null }
    )
    expect(apiModule.fetchApi).not.toHaveBeenCalledWith('/auth/login', expect.anything())
    expect(useStore.getState().auth.isAuthenticated).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: /Forgot password/i }))
    expect(mockNavigate).toHaveBeenLastCalledWith('/forgot-password', {
      state: { email: 'returning@example.org' },
    })
  })

  it('supports the old registration response and lets the student start with a clean email', async () => {
    await submitConflictingSignup(
      new Error('Registration failed. Email or username may be unavailable')
    )
    await screen.findByPlaceholderText('Enter your password')
    fireEvent.click(screen.getByRole('button', { name: /with a different email/i }))
    expect(await screen.findByPlaceholderText(/Min 8 characters/i)).toHaveValue('')
    expect(screen.getByLabelText(/Email Address/i)).toHaveValue('')
    expect(screen.queryByText(/You may already have an account/)).not.toBeInTheDocument()
  })

  it('keeps the signup form open on unrelated errors', async () => {
    await submitConflictingSignup(Object.assign(new Error('Try again later'), { code: 'CONFLICT' }))
    // The alert mounts before its opacity transition finishes.
    await waitFor(() => expect(screen.getByText('Try again later')).toBeVisible())
    expect(screen.getByRole('tab', { name: /Create Account/i })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(screen.queryByText(/You may already have an account/)).not.toBeInTheDocument()
  })

  it('rejects common password patterns client-side during signup before calling /auth/register', async () => {
    render(<AuthPage />)

    fireEvent.click(screen.getByRole('tab', { name: /Create Account/i }))
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'learner@example.com' },
    })
    fireEvent.change(await screen.findByPlaceholderText(/Min 8 characters/i), {
      target: { value: 'Password@123!' },
    })
    fireEvent.change(screen.getByPlaceholderText(/Re-enter your password/i), {
      target: { value: 'Password@123!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }))

    expect(await screen.findByText(/Avoid common words or sequences/i)).toBeInTheDocument()
    expect(apiModule.fetchApi).not.toHaveBeenCalledWith('/auth/register', expect.anything())
  })
})
