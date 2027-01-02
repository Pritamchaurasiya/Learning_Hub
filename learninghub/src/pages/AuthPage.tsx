import React, { useState, useEffect, useRef, useMemo, useCallback, memo } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { useStore } from '../stores/useStore'
import { authDestination } from '../utils/authDestination'
import { fetchApi } from '../utils/api'
import { setWsAuthToken } from '../services/examStationWebSocketService'
import {
  ArrowRight,
  Lock,
  Mail,
  Sparkles,
  Eye,
  EyeOff,
  Shield,
  AlertCircle,
  Loader2,
  Check,
  Fingerprint,
} from 'lucide-react'
import { SEO } from '../components/SEO'
import { Button } from '../components/ui/Button'
import { Wordmark } from '../components/landing/Wordmark'
import { StudyIllustration } from '../components/landing/StudyIllustration'
import { SocialAccounts } from '../components/SocialAccounts'
import { providerName, type Signup } from '../services/socialSignIn'
import {
  PasskeyLogin,
  passkeyButtonClass,
  passkeysSupported,
  registerWithPasskey,
} from '../components/Passkeys'
import type { User } from '../types/user'

interface FieldErrors {
  email?: string
  password?: string
  confirmPassword?: string
}

const EASE_OUT = [0.22, 1, 0.36, 1] as const
const SYMBOL_RE = /[^A-Za-z0-9]/
// Keep in sync with backend validatePasswordStrength in backend/src/config/security.ts
const COMMON_PASSWORD_PATTERNS = [
  'password',
  '123456',
  'qwerty',
  'abc123',
  'letmein',
  'welcome',
  'admin',
  'login',
  'master',
  'root',
] as const

const hasCommonPasswordPattern = (pass: string) => {
  const lower = pass.toLowerCase()
  return COMMON_PASSWORD_PATTERNS.some(pattern => lower.includes(pattern))
}

function suggestPassword() {
  // 144 random bits, plus a fixed prefix to satisfy every composition requirement.
  let value: string
  do {
    value = `K7!m${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')}`
  } while (hasCommonPasswordPattern(value))
  return value
}

const AuthPage = memo(function AuthPage() {
  const [isLogin, setIsLogin] = useState(
    () => new URLSearchParams(window.location.search).get('mode') !== 'signup'
  )
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [backup, setBackup] = useState('')
  const [copyMessage, setCopyMessage] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [signup, setSignup] = useState<Signup | null>(null)
  const [alternativeBusy, setAlternativeBusy] = useState(false)
  const [slowRequest, setSlowRequest] = useState(false)
  const [demoLoading, setDemoLoading] = useState<'STUDENT' | 'ADMIN' | null>(null)
  const [authError, setAuthError] = useState('')
  const [recoveringSignup, setRecoveringSignup] = useState(false)
  const [serviceError, setServiceError] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  // MFA 2FA Challenge State
  const [isMfaChallenge, setIsMfaChallenge] = useState(false)
  const [mfaSessionToken, setMfaSessionToken] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [mfaLoading, setMfaLoading] = useState(false)
  const [mfaError, setMfaError] = useState<string | null>(null)

  const mfaInput = useRef<HTMLInputElement>(null)
  const [capsLock, setCapsLock] = useState(false)
  const checkCapsLock = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.target instanceof HTMLInputElement && e.target.type === 'password')
      setCapsLock(e.getModifierState('CapsLock'))
  }
  const loginTabRef = useRef<HTMLButtonElement | null>(null)
  const signupTabRef = useRef<HTMLButtonElement | null>(null)
  const setAuth = useStore(state => state.setAuth)
  const addToast = useStore(state => state.addToast)
  const navigate = useNavigate()
  const location = useLocation()

  const from = useMemo(() => authDestination(location.state), [location.state])
  const usingPasskey = Boolean(backup) && !isLogin && !signup
  const choosePasskey = (enabled: boolean) => {
    setBackup(enabled ? suggestPassword() : '')
    setCopyMessage('')
    setShowPassword(false)
    setShowConfirmPassword(false)
    setAuthError('')
    setFieldErrors({})
    requestAnimationFrame(() => document.getElementById('auth-email')?.focus())
  }
  async function copyBackup() {
    try {
      await navigator.clipboard.writeText(backup)
      setCopyMessage('Copied. Save it in your password manager.')
    } catch {
      setShowPassword(true)
      setCopyMessage('Select the password and copy it manually.')
      document.querySelector<HTMLInputElement>('#auth-password')?.select()
    }
  }
  const isBusy = loading || Boolean(demoLoading) || alternativeBusy

  useEffect(() => {
    setBackup('')
    setServiceError(false)
    setFieldErrors({})
    setAuthError('')
    setCapsLock(false)
    setShowPassword(false)
    setShowConfirmPassword(false)
    setPassword('')
    setConfirmPassword('')
  }, [isLogin])

  // Hide revealed credentials when switching apps or leaving via browser history.
  useEffect(() => {
    if (!showPassword && !showConfirmPassword) return
    const mask = () => {
      setShowPassword(false)
      setShowConfirmPassword(false)
    }
    const onVisibilityChange = () => {
      if (document.hidden) mask()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', mask)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', mask)
    }
  }, [showPassword, showConfirmPassword])

  useEffect(() => {
    if (!loading && !mfaLoading && !alternativeBusy) {
      setSlowRequest(false)
      return
    }
    const timer = window.setTimeout(() => setSlowRequest(true), 4000)
    return () => window.clearTimeout(timer)
  }, [loading, mfaLoading, alternativeBusy])

  // Warn before visitors enter credentials when the Pages API is unconfigured.
  useEffect(() => {
    if (import.meta.env.VITE_API_URL !== '/api/v1') return
    const controller = new AbortController()
    void fetch('/api/v1/health', {
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
    })
      .then(async response => {
        if (response.status !== 503) return
        const data = await response.json()
        if (!controller.signal.aborted && data?.code === 'BACKEND_NOT_CONFIGURED') {
          setServiceError(true)
        }
      })
      .catch(() => {
        // A failed health probe alone should never block authentication.
      })
    return () => controller.abort()
  }, [])

  // Read ?mode=signup from direct links.
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const mode = params.get('mode')
    if (mode === 'signup') {
      setIsLogin(false)
    } else if (mode === 'login') {
      setIsLogin(true)
    }
  }, [location.search])

  const validate = (email: string, password: string, confirmPassword: string): boolean => {
    const errors: FieldErrors = {}

    if (!email.trim()) {
      errors.email = 'Email is required'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = 'Invalid email format'
    }

    if (!password) {
      errors.password = 'Password is required'
    } else if (password.length > 128) {
      errors.password = 'Use at most 128 characters'
    } else if (!isLogin) {
      // Validate password strength during signup
      if (password.length < 8) {
        errors.password = 'Must be at least 8 characters'
      } else if (!/[A-Z]/.test(password)) {
        errors.password = 'Must contain an uppercase letter'
      } else if (!/[a-z]/.test(password)) {
        errors.password = 'Must contain a lowercase letter'
      } else if (!/[0-9]/.test(password)) {
        errors.password = 'Must contain a number'
      } else if (!SYMBOL_RE.test(password)) {
        errors.password = 'Must contain a special character'
      } else if (hasCommonPasswordPattern(password)) {
        errors.password = 'Avoid common words or sequences (password, 123456, admin)'
      }
    }

    if (!isLogin && password !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match'
    }

    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const switchMode = useCallback(
    (nextIsLogin: boolean, reason: 'user' | 'conflict' = 'user') => {
      if ((isBusy && reason === 'user') || nextIsLogin === isLogin) return
      const params = new URLSearchParams(location.search)
      params.set('mode', nextIsLogin ? 'login' : 'signup')
      if (recoveringSignup && !nextIsLogin) setEmail('')
      setRecoveringSignup(reason === 'conflict')
      setSignup(null)
      setIsLogin(nextIsLogin)
      void navigate(
        { pathname: '/auth', search: params.toString() },
        { state: location.state, replace: true }
      )
    },
    [isBusy, isLogin, recoveringSignup, location.search, location.state, navigate]
  )

  const beginMfa = useCallback((token: string) => {
    setRecoveringSignup(false)
    setPassword('')
    setConfirmPassword('')
    setShowPassword(false)
    setShowConfirmPassword(false)
    setCapsLock(false)
    setAuthError('')
    setFieldErrors({})
    setMfaSessionToken(token)
    setMfaCode('')
    setMfaError(null)
    setIsMfaChallenge(true)
  }, [])

  const handleAlternativeLogin = useCallback(
    (result: { user: User } | { mfaRequired: true; mfaSessionToken: string }) => {
      if ('mfaRequired' in result && result.mfaRequired) {
        beginMfa(result.mfaSessionToken)
        return
      }
      if ('user' in result && result.user?.id) {
        setAuth('', null, result.user)
        setWsAuthToken('')
        addToast({ message: 'Welcome back!', type: 'success' })
        void navigate(from, { replace: true })
      }
    },
    [addToast, beginMfa, from, navigate, setAuth]
  )

  const completeSignup = useCallback((verified: Signup) => {
    setRecoveringSignup(false)
    setBackup('')
    setEmail(verified.email)
    setIsLogin(false)
    setSignup(verified)
  }, [])

  const handleAuth = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (isBusy) return
    setAuthError('')
    // Password managers can fill inputs without dispatching React change events.
    const fields = new FormData(e.currentTarget)
    const email = String(fields.get('email') ?? '')
      .trim()
      .toLowerCase()
    const password = usingPasskey ? backup : String(fields.get('password') ?? '')
    const confirmation = usingPasskey ? backup : String(fields.get('confirmPassword') ?? '')
    setEmail(email)
    if (!usingPasskey) {
      setPassword(password)
      setConfirmPassword(confirmation)
    }
    if (!validate(email, password, confirmation)) {
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus()
      )
      return
    }

    setServiceError(false)
    setLoading(true)
    try {
      if (usingPasskey) {
        const result = await registerWithPasskey(email, password)
        if (!result?.user?.id)
          throw new Error('Could not confirm registration. Try signing in with your passkey.')
        setBackup('')
        setAuth('', null, result.user)
        setWsAuthToken('')
        addToast({ message: 'Account created successfully!', type: 'success' })
        void navigate(from, { replace: true })
        return
      }
      const endpoint = isLogin ? '/auth/login' : signup ? '/auth/social/register' : '/auth/register'

      const body = { email, password, provider: !isLogin && signup ? signup.provider : undefined }

      const response = await fetchApi(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      })

      const data = response?.data ?? response

      if (data?.mfaRequired && data?.mfaSessionToken) {
        beginMfa(data.mfaSessionToken)
        return
      }

      const user = data?.user ?? data

      if (user?.id) {
        const tokens = data?.tokens ?? data
        const accessToken = tokens?.token ?? tokens?.accessToken ?? ''
        const refreshToken = tokens?.refreshToken ?? tokens?.refresh ?? null
        setAuth(accessToken, refreshToken, user)
        // Store access token in memory for WebSocket connections (not localStorage)
        setWsAuthToken(accessToken)
        addToast({
          message: isLogin ? 'Welcome back!' : 'Account created successfully!',
          type: 'success',
        })
        void navigate(from, { replace: true })
      } else {
        addToast({
          message: response?.message ?? data?.message ?? 'Authentication failed. Please try again.',
          type: 'error',
        })
      }
    } catch (error: unknown) {
      const rawMsg = error instanceof Error ? error.message : 'An unexpected error occurred'
      // Older API instances may still return the original validation message during a rollout.
      if (
        !isLogin &&
        ((error instanceof Error && 'code' in error && error.code === 'REGISTRATION_CONFLICT') ||
          rawMsg === 'Registration failed. Email or username may be unavailable' ||
          rawMsg === 'Use another email or sign in to your existing account.')
      ) {
        // Never replay a signup password or generated backup as a login attempt.
        setPassword('')
        setConfirmPassword('')
        setBackup('')
        switchMode(true, 'conflict')
        return
      }
      if (
        /Failed to fetch|NetworkError|Network request failed|ECONNREFUSED|abort|ENOTFOUND|Server error|Backend API returned HTML|timed out/i.test(
          rawMsg
        )
      ) {
        setServiceError(true)
      } else {
        setAuthError(rawMsg)
        requestAnimationFrame(() => document.getElementById('auth-error')?.focus())
      }
    } finally {
      setLoading(false)
    }
  }

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (mfaLoading || mfaCode.length !== 6) return
    setMfaLoading(true)
    setMfaError(null)
    try {
      const response = await fetchApi('/auth/mfa/verify-login', {
        method: 'POST',
        body: JSON.stringify({
          mfaSessionToken,
          token: mfaCode,
        }),
      })

      const data = response?.data ?? response
      const user = data?.user ?? data

      if (user?.id) {
        const tokens = data?.tokens ?? data
        const accessToken = tokens?.token ?? tokens?.accessToken ?? ''
        const refreshToken = tokens?.refreshToken ?? tokens?.refresh ?? null
        setAuth(accessToken, refreshToken, user)
        // Store access token in memory for WebSocket connections (not localStorage)
        setWsAuthToken(accessToken)
        addToast({
          message: 'Welcome back!',
          type: 'success',
        })
        void navigate(from, { replace: true })
      } else {
        throw new Error(response?.message ?? data?.message ?? 'MFA verification failed')
      }
    } catch (error: unknown) {
      setMfaError(error instanceof Error ? error.message : 'Invalid MFA verification code')
      mfaInput.current?.focus()
      mfaInput.current?.select()
    } finally {
      setMfaLoading(false)
    }
  }

  const handleInstantDemo = async (role: 'STUDENT' | 'ADMIN' = 'STUDENT') => {
    if (isBusy) return
    setDemoLoading(role)
    try {
      const response = await fetchApi('/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ role }),
      })

      const data = response?.data ?? response
      if (data?.mfaRequired && data?.mfaSessionToken) {
        beginMfa(data.mfaSessionToken)
        return
      }
      const user = data?.user ?? data

      if (user?.id) {
        const tokens = data?.tokens ?? data
        const accessToken = tokens?.token ?? tokens?.accessToken ?? ''
        const refreshToken = tokens?.refreshToken ?? tokens?.refresh ?? null

        setAuth(accessToken, refreshToken, user)
        setWsAuthToken(accessToken)

        addToast({
          message: `Welcome ${user.username || (role === 'ADMIN' ? 'Admin' : 'Student')}! Exploring in Instant Demo Mode.`,
          type: 'success',
        })
        void navigate(from, { replace: true })
        return
      } else {
        throw new Error(response?.message || 'Demo login failed')
      }
    } catch {
      addToast({
        message: 'Demo sign-in is unavailable. Check the local server configuration.',
        type: 'error',
      })
    } finally {
      setDemoLoading(null)
    }
  }

  const returningToLibrary = typeof from !== 'string' && from.pathname === '/library'
  const returningToTest = typeof from !== 'string' && from.pathname.startsWith('/tests-a')
  return (
    <MotionConfig reducedMotion="user">
      <main className="lh-auth">
        <SEO
          title={isLogin ? 'Sign In - LearningHub' : 'Create Account - LearningHub'}
          description={
            isLogin
              ? 'Sign in to access your LearningHub dashboard'
              : 'Join LearningHub to master your skills'
          }
          noindex={true}
        />
        <motion.div
          className="lh-account"
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.26, ease: EASE_OUT }}
        >
          <aside className="lh-poster">
            <StudyIllustration />
            <h2>One lesson at a time.</h2>
            <p>Your saved lessons, practice sessions and test results, together on every device.</p>
          </aside>
          <section aria-label="LearningHub account" className="lh-form">
            <div className="mb-4">
              <Wordmark />
              {!isMfaChallenge && (
                <div
                  role="tablist"
                  aria-label="Account mode"
                  className="lh-auth-tabs"
                  onKeyDown={e => {
                    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                      e.preventDefault()
                      const next = !isLogin
                      switchMode(next)
                      ;(next ? loginTabRef : signupTabRef).current?.focus()
                    } else if (e.key === 'Home') {
                      e.preventDefault()
                      switchMode(true)
                      loginTabRef.current?.focus()
                    } else if (e.key === 'End') {
                      e.preventDefault()
                      switchMode(false)
                      signupTabRef.current?.focus()
                    }
                  }}
                >
                  <button
                    ref={loginTabRef}
                    id="auth-tab-login"
                    type="button"
                    role="tab"
                    tabIndex={isLogin ? 0 : -1}
                    aria-selected={isLogin}
                    aria-controls="auth-tabpanel"
                    disabled={isBusy}
                    onClick={() => switchMode(true)}
                    className="lh-auth-tab"
                  >
                    {isLogin && (
                      <motion.span
                        layoutId="auth-mode-pill"
                        className="lh-auth-tab-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                        aria-hidden="true"
                      />
                    )}
                    Sign In
                  </button>
                  <button
                    ref={signupTabRef}
                    id="auth-tab-signup"
                    type="button"
                    role="tab"
                    tabIndex={!isLogin ? 0 : -1}
                    aria-selected={!isLogin}
                    aria-controls="auth-tabpanel"
                    disabled={isBusy}
                    onClick={() => switchMode(false)}
                    className="lh-auth-tab"
                  >
                    {!isLogin && (
                      <motion.span
                        layoutId="auth-mode-pill"
                        className="lh-auth-tab-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                        aria-hidden="true"
                      />
                    )}
                    Create Account
                  </button>
                </div>
              )}
              {!isMfaChallenge && (
                <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white mb-1">
                  {isLogin ? 'Welcome back' : 'Create your account'}
                </h1>
              )}
              {slowRequest && (
                <p role="status" className="my-2 text-sm text-slate-700 dark:text-slate-300">
                  Connecting to LearningHub. The first request after a break may take a minute. Keep
                  this page open.
                </p>
              )}
              {serviceError ? (
                <p
                  role="alert"
                  className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100"
                >
                  {isLogin ? 'Sign-in' : 'Registration'} is temporarily unavailable. Please try
                  again later.
                </p>
              ) : isLogin && recoveringSignup && !isMfaChallenge ? (
                <div className="rounded-xl bg-indigo-50 px-3 pt-3 text-sm text-indigo-950 dark:bg-indigo-950 dark:text-indigo-100">
                  <p role="status" id="signup-recovery">
                    You may already have an account. Sign in with your existing password or use
                    Forgot password to reset it.
                  </p>
                  <button
                    type="button"
                    className="min-h-11 font-semibold underline underline-offset-4"
                    disabled={isBusy}
                    onClick={() => switchMode(false)}
                  >
                    Create an account with a different email
                  </button>
                </div>
              ) : (
                !isMfaChallenge && (
                  <p className="text-slate-600 dark:text-slate-300 text-sm">
                    {returningToLibrary && isLogin
                      ? 'Sign in to open your library and save lessons.'
                      : returningToTest && isLogin
                        ? from.search.includes('attempt=')
                          ? 'Sign in to view your saved result.'
                          : 'Sign in to continue to Tests A+.'
                        : isLogin
                          ? 'Continue where you left off.'
                          : 'Save your answers and track your progress.'}
                  </p>
                )
              )}
            </div>
            {signup && !isLogin && (
              <div className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100">
                <p role="status">
                  {providerName(signup.provider)} verified your email. Set a backup password within
                  five minutes to finish creating your account.
                </p>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setSignup(null)
                    setAuthError('')
                    setEmail('')
                    setPassword('')
                    setConfirmPassword('')
                  }}
                  className="min-h-11 font-semibold underline underline-offset-4"
                >
                  Use another account
                </button>
              </div>
            )}
            <AnimatePresence mode="wait" initial={false}>
              {isMfaChallenge ? (
                <motion.form
                  key="mfa"
                  onSubmit={handleMfaSubmit}
                  className="relative z-10 space-y-6"
                  data-testid="mfa-challenge-form"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.16, ease: EASE_OUT }}
                >
                  <div className="text-center space-y-2 mb-2">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-900/35 flex items-center justify-center text-indigo-600 dark:text-indigo-300">
                      <Shield className="w-7 h-7" />
                    </div>
                    <h1>Two-Factor Verification</h1>
                    <p id="mfa-instructions" className="text-sm text-slate-600 dark:text-slate-300">
                      Enter the six-digit code from your authenticator app.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <input
                      ref={mfaInput}
                      id="auth-mfa-code"
                      name="code"
                      aria-describedby={
                        mfaError ? 'mfa-instructions mfa-error' : 'mfa-instructions'
                      }
                      readOnly={mfaLoading}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      aria-label="Six-digit verification code"
                      aria-invalid={Boolean(mfaError)}
                      data-testid="auth-mfa-code"
                      type="text"
                      autoFocus
                      placeholder="000000"
                      value={mfaCode}
                      onChange={e => {
                        setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                        if (mfaError) setMfaError(null)
                      }}
                      className="lh-field lh-code"
                    />
                    {mfaError && (
                      <motion.p
                        id="mfa-error"
                        key={mfaError}
                        initial={{ opacity: 0, x: 0 }}
                        animate={{ opacity: 1, x: [0, -6, 6, -4, 4, 0] }}
                        transition={{ duration: 0.32 }}
                        className="text-xs text-red-600 dark:text-red-400 mt-1 flex items-center justify-center gap-1 font-bold"
                        role="alert"
                      >
                        <AlertCircle className="h-3.5 w-3.5" />
                        {mfaError}
                      </motion.p>
                    )}
                  </div>

                  <div className="space-y-3 pt-2">
                    <Button
                      type="submit"
                      disabled={mfaCode.length !== 6 || mfaLoading}
                      isLoading={mfaLoading}
                      fullWidth
                      size="lg"
                      className="lh-auth-submit"
                    >
                      Verify & Continue
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      fullWidth
                      disabled={mfaLoading}
                      onClick={() => {
                        setIsMfaChallenge(false)
                        setMfaCode('')
                        setMfaSessionToken('')
                        setMfaError(null)
                      }}
                      className="rounded-xl text-sm font-semibold"
                    >
                      Cancel & Back to Login
                    </Button>
                  </div>
                </motion.form>
              ) : (
                <motion.div
                  key={isLogin ? 'login' : 'signup'}
                  id="auth-tabpanel"
                  role="tabpanel"
                  aria-labelledby={isLogin ? 'auth-tab-login' : 'auth-tab-signup'}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.16, ease: EASE_OUT }}
                >
                  <form
                    onSubmit={handleAuth}
                    onKeyDown={checkCapsLock}
                    onKeyUp={checkCapsLock}
                    onBlur={() => setCapsLock(false)}
                    aria-busy={loading}
                    className="relative z-10 space-y-3.5"
                    noValidate
                  >
                    {authError && (
                      <motion.p
                        id="auth-error"
                        tabIndex={-1}
                        key={authError}
                        role="alert"
                        initial={{ opacity: 0, x: 0 }}
                        animate={{ opacity: 1, x: [0, -6, 6, -4, 4, 0] }}
                        transition={{ duration: 0.32 }}
                        className="text-sm rounded-lg bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-rose-800 dark:text-rose-200 flex items-start gap-2"
                      >
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{authError}</span>
                      </motion.p>
                    )}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="auth-email"
                        className="block text-sm font-medium text-gray-700 dark:text-gray-300"
                      >
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                        <input
                          id="auth-email"
                          type="email"
                          name="email"
                          autoCapitalize="none"
                          spellCheck={false}
                          required
                          readOnly={Boolean(signup) && !isLogin}
                          value={email}
                          onChange={e => {
                            setEmail(e.target.value)
                            setRecoveringSignup(false)
                            setAuthError('')
                            if (fieldErrors.email)
                              setFieldErrors(prev => ({ ...prev, email: undefined }))
                          }}
                          placeholder="you@example.com"
                          autoComplete={isLogin ? 'username' : 'email'}
                          enterKeyHint="next"
                          className="lh-field"
                          aria-invalid={!!fieldErrors.email}
                          aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                          aria-errormessage={fieldErrors.email ? 'auth-email-error' : undefined}
                        />
                        {fieldErrors.email && (
                          <div className="absolute right-3 top-1/2 -translate-y-1/2">
                            <AlertCircle className="h-4 w-4 text-red-500" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      {fieldErrors.email && (
                        <p
                          id="auth-email-error"
                          className="text-xs text-red-600 dark:text-red-400 mt-1 flex items-center gap-1"
                          role="alert"
                        >
                          <AlertCircle className="h-3 w-3" aria-hidden="true" />
                          {fieldErrors.email}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <label
                          htmlFor="auth-password"
                          className="text-sm font-medium text-gray-700 dark:text-gray-300"
                        >
                          {usingPasskey ? 'Backup password' : 'Password'}
                        </label>
                        {isLogin ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={e => {
                              const form = e.currentTarget.form
                              const address = form ? new FormData(form).get('email') : email
                              void navigate('/forgot-password', {
                                state: { email: String(address ?? '').trim() },
                              })
                            }}
                            className="-my-2 min-h-9 text-[13px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                          >
                            Forgot password?
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              if (usingPasskey) return void copyBackup()
                              const suggested = suggestPassword()
                              setPassword(suggested)
                              setConfirmPassword(suggested)
                              setShowPassword(true)
                              setShowConfirmPassword(false)
                              setFieldErrors(prev => ({ email: prev.email }))
                              setAuthError('')
                            }}
                            className="-my-2 min-h-9 text-[13px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                          >
                            {usingPasskey ? 'Copy password' : 'Suggest strong password'}
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                        <input
                          id="auth-password"
                          autoFocus={isLogin && recoveringSignup}
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          readOnly={usingPasskey}
                          value={usingPasskey ? backup : password}
                          onChange={e => {
                            setPassword(e.target.value)
                            setAuthError('')
                            if (fieldErrors.confirmPassword)
                              setFieldErrors(prev => ({ ...prev, confirmPassword: undefined }))
                            if (fieldErrors.password)
                              setFieldErrors(prev => ({ ...prev, password: undefined }))
                          }}
                          placeholder={isLogin ? 'Enter your password' : 'Min 8 characters'}
                          autoComplete={isLogin ? 'current-password' : 'new-password'}
                          className="lh-field"
                          enterKeyHint={isLogin ? 'go' : 'next'}
                          aria-invalid={!!fieldErrors.password}
                          aria-describedby={
                            usingPasskey
                              ? 'backup-hint'
                              : fieldErrors.password
                                ? 'auth-password-error'
                                : isLogin && recoveringSignup
                                  ? 'signup-recovery'
                                  : undefined
                          }
                          aria-errormessage={
                            fieldErrors.password ? 'auth-password-error' : undefined
                          }
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-0 top-1/2 -translate-y-1/2 grid place-items-center h-11 w-11 text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {fieldErrors.password && (
                        <p
                          id="auth-password-error"
                          className="text-xs text-red-600 dark:text-red-400 mt-1 flex items-center gap-1"
                          role="alert"
                        >
                          <AlertCircle className="h-3 w-3" aria-hidden="true" />
                          {fieldErrors.password}
                        </p>
                      )}
                      {capsLock && (
                        <p
                          role="status"
                          className="text-xs font-medium text-amber-800 dark:text-amber-300"
                        >
                          Caps Lock is on
                        </p>
                      )}
                      {usingPasskey && (
                        <p
                          id="backup-hint"
                          role="status"
                          className="text-sm text-slate-600 dark:text-slate-300"
                        >
                          {copyMessage ||
                            'Save this password for another device or account settings. Your device will ask for your fingerprint, face or PIN.'}
                        </p>
                      )}
                    </div>

                    {!isLogin && !usingPasskey && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <label
                            htmlFor="auth-confirm-password"
                            className="block text-sm font-medium text-gray-700 dark:text-gray-300"
                          >
                            Confirm Password
                          </label>
                          {password && password === confirmPassword && (
                            <span
                              role="status"
                              className="flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                            >
                              <Check className="h-4 w-4" aria-hidden />
                              Passwords match
                            </span>
                          )}
                        </div>
                        <div className="relative">
                          <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                          <input
                            id="auth-confirm-password"
                            name="confirmPassword"
                            type={showConfirmPassword ? 'text' : 'password'}
                            required
                            value={confirmPassword}
                            onChange={e => {
                              setConfirmPassword(e.target.value)
                              if (fieldErrors.confirmPassword)
                                setFieldErrors(prev => ({ ...prev, confirmPassword: undefined }))
                            }}
                            placeholder="Re-enter your password"
                            autoComplete="new-password"
                            className="lh-field"
                            enterKeyHint="go"
                            aria-invalid={!!fieldErrors.confirmPassword}
                            aria-describedby={
                              fieldErrors.confirmPassword
                                ? 'auth-confirm-password-error'
                                : undefined
                            }
                            aria-errormessage={
                              fieldErrors.confirmPassword
                                ? 'auth-confirm-password-error'
                                : undefined
                            }
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                            className="absolute right-0 top-1/2 -translate-y-1/2 grid place-items-center h-11 w-11 text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                            aria-label={
                              showConfirmPassword
                                ? 'Hide confirm password'
                                : 'Show confirm password'
                            }
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        {fieldErrors.confirmPassword && (
                          <p
                            id="auth-confirm-password-error"
                            className="text-xs text-red-600 dark:text-red-400 mt-1 flex items-center gap-1"
                            role="alert"
                          >
                            <AlertCircle className="h-3 w-3" aria-hidden="true" />
                            {fieldErrors.confirmPassword}
                          </p>
                        )}
                      </div>
                    )}

                    <Button
                      type="submit"
                      rightIcon={<ArrowRight aria-hidden className="h-4 w-4" />}
                      isLoading={loading}
                      disabled={isBusy}
                      fullWidth
                      size="lg"
                      className="lh-auth-submit min-h-12 rounded-xl motion-safe:transition-transform motion-safe:active:scale-[0.98]"
                    >
                      {loading
                        ? isLogin
                          ? 'Signing in…'
                          : 'Creating account…'
                        : isLogin
                          ? 'Sign In'
                          : usingPasskey
                            ? 'Create with passkey'
                            : 'Create Account'}
                    </Button>
                  </form>

                  {usingPasskey && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => choosePasskey(false)}
                      className="mt-2 w-full min-h-11 text-sm font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                    >
                      Use a password instead
                    </button>
                  )}
                  {!signup && !usingPasskey && (
                    <div className="lh-alternatives">
                      <div className="lh-divider">or</div>
                      {isLogin && (
                        <PasskeyLogin
                          disabled={isBusy}
                          onBusy={setAlternativeBusy}
                          onLogin={handleAlternativeLogin}
                        />
                      )}
                      {!isLogin && passkeysSupported() && (
                        <button
                          type="button"
                          disabled={isBusy}
                          className={passkeyButtonClass}
                          onClick={() => choosePasskey(true)}
                        >
                          <Fingerprint aria-hidden className="h-5 w-5" />
                          Continue with a passkey
                        </button>
                      )}
                      <SocialAccounts
                        disabled={isBusy}
                        onBusy={setAlternativeBusy}
                        onLogin={handleAlternativeLogin}
                        onSignup={completeSignup}
                      />
                    </div>
                  )}
                  <div className="mt-1.5 text-center relative z-10">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {isLogin ? "Don't have an account?" : 'Already have an account?'}{' '}
                      <motion.button
                        type="button"
                        disabled={isBusy}
                        onClick={() => switchMode(!isLogin)}
                        className="min-h-11 font-semibold text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-60"
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        aria-label={isLogin ? 'Switch to sign up' : 'Switch to sign in'}
                      >
                        {isLogin ? 'Sign up' : 'Sign in'}
                      </motion.button>
                    </p>
                    <nav className="lh-guest" aria-label="Explore without an account">
                      <Link to="/practice">Guest Practice</Link>
                      <span aria-hidden>·</span>
                      <Link to="/ai-tutor?local=1">Offline AI Tutor</Link>
                    </nav>
                  </div>
                  {import.meta.env.DEV && isLogin && (
                    <motion.div
                      className="mt-6 relative z-10"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: 0.25 }}
                    >
                      <div className="relative">
                        <div className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-gray-200 dark:border-gray-700" />
                        </div>
                        <div className="relative flex justify-center text-xs uppercase">
                          <span className="bg-white dark:bg-gray-800 px-2.5 text-gray-500 dark:text-gray-400 font-semibold tracking-wider">
                            Quick Demo Access
                          </span>
                        </div>
                      </div>

                      {/* 1-Click Instant Demo Login Buttons */}
                      <div className="mt-4 grid grid-cols-2 gap-2.5">
                        <motion.button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleInstantDemo('STUDENT')}
                          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-primary-500/40 bg-primary-50/50 dark:bg-primary-950/30 text-primary-700 dark:text-primary-300 text-xs font-bold hover:bg-primary-100/70 dark:hover:bg-primary-900/40 shadow-sm transition-all disabled:opacity-60"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                        >
                          {demoLoading === 'STUDENT' ? (
                            <Loader2 className="h-4 w-4 animate-spin text-primary-500" />
                          ) : (
                            <Sparkles className="h-4 w-4 text-primary-500" />
                          )}
                          <span>Instant Student</span>
                        </motion.button>
                        <motion.button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleInstantDemo('ADMIN')}
                          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 text-xs font-bold hover:bg-amber-100/70 dark:hover:bg-amber-900/40 shadow-sm transition-all disabled:opacity-60"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                        >
                          {demoLoading === 'ADMIN' ? (
                            <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
                          ) : (
                            <Shield className="h-4 w-4 text-amber-500" />
                          )}
                          <span>Instant Admin</span>
                        </motion.button>
                      </div>
                    </motion.div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </motion.div>
      </main>
    </MotionConfig>
  )
})

export default AuthPage
