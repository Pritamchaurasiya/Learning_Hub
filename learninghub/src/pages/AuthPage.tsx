import React, { useState, useEffect, useRef, useMemo, useCallback, memo } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { useStore } from '../stores/useStore'
import { authDestination } from '../utils/authDestination'
import { fetchApi } from '../utils/api'
import { setWsAuthToken } from '../services/examStationWebSocketService'
import {
  Lock,
  Mail,
  Sparkles,
  Eye,
  EyeOff,
  Shield,
  AlertCircle,
  Loader2,
  Check,
} from 'lucide-react'
import { SEO } from '../components/SEO'
import { Button } from '../components/ui/Button'
import { Wordmark } from '../components/landing/Wordmark'
import { StudyIllustration } from '../components/landing/StudyIllustration'
import { SocialAccounts } from '../components/SocialAccounts'
import { providerName, type Signup } from '../services/socialSignIn'
import { PasskeyLogin } from '../components/Passkeys'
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

const PASSWORD_RULES = [
  { key: 'len', label: '8+ chars', test: (pass: string) => pass.length >= 8 },
  {
    key: 'case',
    label: 'Upper & lower',
    test: (pass: string) => /[a-z]/.test(pass) && /[A-Z]/.test(pass),
  },
  { key: 'num', label: 'Number', test: (pass: string) => /[0-9]/.test(pass) },
  { key: 'sym', label: 'Symbol', test: (pass: string) => SYMBOL_RE.test(pass) },
  {
    key: 'common',
    label: 'No common words (e.g. password, 123456, admin, qwerty)',
    test: (pass: string) => pass.length > 0 && !hasCommonPasswordPattern(pass),
  },
] as const

const calculatePasswordStrength = (pass: string) => {
  if (!pass) return 0
  return PASSWORD_RULES.reduce((score, rule) => score + (rule.test(pass) ? 1 : 0), 0)
}

const POSTER_CHIPS = [
  { icon: Sparkles, label: 'Free Forever · Multiple Sign-In Options' },
  { icon: Shield, label: 'Private HttpOnly Sessions' },
  { icon: Check, label: 'Progress Synced Everywhere' },
] as const

const AuthPage = memo(function AuthPage() {
  const [isLogin, setIsLogin] = useState(
    () => new URLSearchParams(window.location.search).get('mode') !== 'signup'
  )
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [signup, setSignup] = useState<Signup | null>(null)
  const [alternativeBusy, setAlternativeBusy] = useState(false)
  const [slowRequest, setSlowRequest] = useState(false)
  const [demoLoading, setDemoLoading] = useState<'STUDENT' | 'ADMIN' | null>(null)
  const [authError, setAuthError] = useState('')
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

  const posterRef = useRef<HTMLElement | null>(null)
  const loginTabRef = useRef<HTMLButtonElement | null>(null)
  const signupTabRef = useRef<HTMLButtonElement | null>(null)
  const setAuth = useStore(state => state.setAuth)
  const addToast = useStore(state => state.addToast)
  const navigate = useNavigate()
  const location = useLocation()

  const from = useMemo(() => authDestination(location.state), [location.state])
  const isBusy = loading || Boolean(demoLoading) || alternativeBusy

  useEffect(() => {
    setServiceError(false)
    setFieldErrors({})
    setAuthError('')
    setShowPassword(false)
    setShowConfirmPassword(false)
    setPassword('')
    setConfirmPassword('')
  }, [isLogin])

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
    (nextIsLogin: boolean) => {
      if (isBusy || nextIsLogin === isLogin) return
      const params = new URLSearchParams(location.search)
      params.set('mode', nextIsLogin ? 'login' : 'signup')
      setSignup(null)
      setIsLogin(nextIsLogin)
      void navigate(
        { pathname: '/auth', search: params.toString() },
        { state: location.state, replace: true }
      )
    },
    [isBusy, isLogin, location.search, location.state, navigate]
  )

  const handlePosterMove = useCallback((e: React.MouseEvent<HTMLElement>) => {
    const el = posterRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    el.style.setProperty('--spot-x', `${x.toFixed(1)}%`)
    el.style.setProperty('--spot-y', `${y.toFixed(1)}%`)
  }, [])

  const handleAlternativeLogin = useCallback(
    (result: { user: User } | { mfaRequired: true; mfaSessionToken: string }) => {
      if ('mfaRequired' in result && result.mfaRequired) {
        setMfaSessionToken(result.mfaSessionToken)
        setIsMfaChallenge(true)
        setMfaCode('')
        setMfaError(null)
        addToast({
          message: 'Two-factor verification required. Enter your 6-digit code.',
          type: 'info',
        })
        return
      }
      if ('user' in result && result.user?.id) {
        setAuth('', null, result.user)
        setWsAuthToken('')
        addToast({ message: 'Welcome back!', type: 'success' })
        void navigate(from, { replace: true })
      }
    },
    [addToast, from, navigate, setAuth]
  )

  const completeSignup = useCallback((verified: Signup) => {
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
    const password = String(fields.get('password') ?? '')
    const confirmation = String(fields.get('confirmPassword') ?? '')
    setEmail(email)
    setPassword(password)
    setConfirmPassword(confirmation)
    if (!validate(email, password, confirmation)) {
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus()
      )
      return
    }

    setServiceError(false)
    setLoading(true)
    try {
      const endpoint = isLogin ? '/auth/login' : signup ? '/auth/social/register' : '/auth/register'

      const body = { email, password, provider: !isLogin && signup ? signup.provider : undefined }

      const response = await fetchApi(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      })

      const data = response?.data ?? response

      if (data?.mfaRequired && data?.mfaSessionToken) {
        setMfaSessionToken(data.mfaSessionToken)
        setIsMfaChallenge(true)
        setMfaCode('')
        setMfaError(null)
        addToast({
          message: 'Two-factor verification required. Enter your 6-digit code.',
          type: 'info',
        })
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
      if (
        /Failed to fetch|NetworkError|Network request failed|ECONNREFUSED|abort|ENOTFOUND|Server error|Backend API returned HTML|timed out/i.test(
          rawMsg
        )
      ) {
        setServiceError(true)
      } else {
        setAuthError(rawMsg)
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
        const errStr = response?.message ?? data?.message ?? 'MFA verification failed'
        setMfaError(errStr)
        addToast({ message: errStr, type: 'error' })
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Invalid MFA verification code'
      setMfaError(message)
      addToast({ message, type: 'error' })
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
        setMfaSessionToken(data.mfaSessionToken)
        setIsMfaChallenge(true)
        setMfaCode('')
        setMfaError(null)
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

  const fieldClass = (field: keyof FieldErrors) => {
    // eslint-disable-next-line security/detect-object-injection
    const hasError = field === 'email' ? fieldErrors.email : fieldErrors[field]
    return `flex h-11 w-full min-h-[48px] rounded-xl border pl-10 pr-3 py-2 text-base sm:text-sm placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 transition-all duration-200 ${
      hasError
        ? 'border-red-400 dark:border-red-500 focus:ring-red-500/20 focus:border-red-500 bg-red-50 dark:bg-red-900/20'
        : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 focus:ring-primary-500/20 focus:border-primary-500 hover:border-gray-300 dark:hover:border-gray-600'
    }`
  }

  const passwordFieldClass = (field: keyof FieldErrors) => {
    // eslint-disable-next-line security/detect-object-injection
    const hasError = field === 'password' ? fieldErrors.password : fieldErrors[field]
    return `flex h-11 w-full min-h-[48px] rounded-xl border pl-10 pr-12 py-2 text-base sm:text-sm placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 transition-all duration-200 ${
      hasError
        ? 'border-red-400 dark:border-red-500 focus:ring-red-500/20 focus:border-red-500 bg-red-50 dark:bg-red-900/20'
        : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 focus:ring-primary-500/20 focus:border-primary-500 hover:border-gray-300 dark:hover:border-gray-600'
    }`
  }

  const strength = calculatePasswordStrength(password)
  const returningToLibrary = typeof from !== 'string' && from.pathname === '/library'
  const returningToTest = typeof from !== 'string' && from.pathname.startsWith('/tests-a')
  const strengthColor =
    strength <= 2
      ? 'bg-red-500'
      : strength === 3
        ? 'bg-amber-500'
        : strength === 4
          ? 'bg-blue-500'
          : 'bg-emerald-500'
  return (
    <MotionConfig reducedMotion="user">
      <main className="lh-auth">
        <div className="lh-auth-orb lh-auth-orb-1" aria-hidden="true" />
        <div className="lh-auth-orb lh-auth-orb-2" aria-hidden="true" />
        <div className="lh-auth-orb lh-auth-orb-3" aria-hidden="true" />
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
          transition={{ duration: 0.45, ease: EASE_OUT }}
        >
          <aside className="lh-poster" ref={posterRef} onMouseMove={handlePosterMove}>
            <div className="lh-poster-orb" aria-hidden="true" />
            <StudyIllustration />
            <motion.h2
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.14, duration: 0.4, ease: EASE_OUT }}
            >
              One lesson at a time.
            </motion.h2>
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.22, duration: 0.4, ease: EASE_OUT }}
            >
              Keep your study path, saved lessons and test results together across devices.
            </motion.p>
            <ul className="lh-poster-chips" aria-label="Account highlights">
              {POSTER_CHIPS.map((chip, idx) => {
                const Icon = chip.icon
                return (
                  <motion.li
                    key={chip.label}
                    className="lh-poster-chip"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.3 + idx * 0.08, duration: 0.38, ease: EASE_OUT }}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{chip.label}</span>
                  </motion.li>
                )
              })}
            </ul>
          </aside>
          <section aria-label="LearningHub account" className="lh-form">
            <div className="mb-5">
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
            {!isMfaChallenge && !signup && (
              <SocialAccounts
                disabled={isBusy}
                onBusy={setAlternativeBusy}
                onLogin={handleAlternativeLogin}
                onSignup={completeSignup}
              />
            )}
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
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-900/20 flex items-center justify-center text-rose-500 shadow-inner">
                      <Shield className="w-7 h-7" />
                    </div>
                    <h2 className="text-xl font-black text-gray-900 dark:text-white uppercase tracking-tight">
                      Two-Factor Verification
                    </h2>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Enter the 6-digit code generated by your authenticator app to complete sign
                      in.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <input
                      id="auth-mfa-code"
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
                      className="w-full bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3.5 text-center text-2xl font-mono font-black tracking-[0.5em] focus:border-rose-500 focus:outline-none dark:text-white transition-colors"
                    />
                    {mfaError && (
                      <motion.p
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
                      className="lh-auth-submit lh-auth-submit--danger rounded-xl font-black uppercase tracking-widest text-xs py-4 bg-rose-600 hover:bg-rose-700 text-white shadow-lg shadow-rose-500/20"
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
                      className="rounded-xl font-black uppercase tracking-widest text-xs py-3"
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
                  {isLogin && (
                    <PasskeyLogin
                      disabled={isBusy}
                      onBusy={setAlternativeBusy}
                      onLogin={handleAlternativeLogin}
                    />
                  )}
                  <form
                    onSubmit={handleAuth}
                    aria-busy={loading}
                    className="relative z-10 space-y-4"
                    noValidate
                  >
                    {authError && (
                      <motion.p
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
                        Email Address <span className="ml-1 text-red-500">*</span>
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
                            if (fieldErrors.email)
                              setFieldErrors(prev => ({ ...prev, email: undefined }))
                          }}
                          placeholder="you@example.com"
                          autoComplete="email"
                          className={fieldClass('email')}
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
                      <label
                        htmlFor="auth-password"
                        className="block text-sm font-medium text-gray-700 dark:text-gray-300"
                      >
                        Password <span className="ml-1 text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                        <input
                          id="auth-password"
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={password}
                          onChange={e => {
                            setPassword(e.target.value)
                            if (fieldErrors.password)
                              setFieldErrors(prev => ({ ...prev, password: undefined }))
                          }}
                          placeholder={isLogin ? 'Enter your password' : 'Min 8 characters'}
                          autoComplete={isLogin ? 'current-password' : 'new-password'}
                          className={passwordFieldClass('password')}
                          aria-invalid={!!fieldErrors.password}
                          aria-describedby={
                            [
                              fieldErrors.password ? 'auth-password-error' : null,
                              !isLogin ? 'auth-password-rules' : null,
                            ]
                              .filter(Boolean)
                              .join(' ') || undefined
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
                      {isLogin && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              navigate('/forgot-password', { state: { email: email.trim() } })
                            }
                            className="min-h-11 py-1 text-sm font-medium text-primary-600 dark:text-primary-400 hover:underline"
                          >
                            Forgot password?
                          </button>
                        </div>
                      )}
                      {!isLogin && (
                        <div className="mt-2 space-y-2">
                          <div
                            className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"
                            role="meter"
                            aria-label="Password strength"
                            aria-valuemin={0}
                            aria-valuemax={PASSWORD_RULES.length}
                            aria-valuenow={strength}
                          >
                            <motion.div
                              className={`h-full w-full origin-left rounded-full transition-colors duration-300 ${strengthColor}`}
                              initial={false}
                              animate={{ scaleX: strength / PASSWORD_RULES.length }}
                              transition={{ duration: 0.25, ease: EASE_OUT }}
                            />
                          </div>
                          <ul
                            id="auth-password-rules"
                            className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs"
                            aria-label="Password requirements"
                          >
                            {PASSWORD_RULES.map(rule => {
                              const met = rule.test(password)
                              return (
                                <li
                                  key={rule.key}
                                  className={`flex items-start gap-1.5 transition-colors duration-200 ${
                                    rule.key === 'common' ? 'col-span-2 ' : ''
                                  }${
                                    met
                                      ? 'font-medium text-emerald-700 dark:text-emerald-300'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  <span
                                    className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                                      met
                                        ? 'border-emerald-500 bg-emerald-500 text-white'
                                        : 'border-slate-300 dark:border-slate-600'
                                    }`}
                                    aria-hidden="true"
                                  >
                                    {met && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                                  </span>
                                  <span>
                                    <span className="sr-only">{met ? 'Met: ' : 'Not met: '}</span>
                                    {rule.label}
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                        </div>
                      )}
                    </div>

                    {!isLogin && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-confirm-password"
                          className="block text-sm font-medium text-gray-700 dark:text-gray-300"
                        >
                          Confirm Password <span className="ml-1 text-red-500">*</span>
                        </label>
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
                            className={`flex h-11 w-full min-h-[48px] rounded-xl border pl-10 pr-12 py-2 text-base sm:text-sm placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 transition-colors duration-200 ${
                              fieldErrors.confirmPassword
                                ? 'border-red-400 dark:border-red-500 focus:ring-red-500/20 focus:border-red-500 bg-red-50 dark:bg-red-900/20'
                                : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 focus:ring-primary-500/20 focus:border-primary-500'
                            }`}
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
                      isLoading={loading}
                      disabled={isBusy}
                      fullWidth
                      size="lg"
                      className="lh-auth-submit min-h-12 rounded-xl motion-safe:transition-transform motion-safe:active:scale-[0.98]"
                    >
                      {isLogin ? 'Sign In' : 'Create Account'}
                    </Button>
                  </form>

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

                  <div className="mt-4 text-center relative z-10">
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
                    <div className="mt-3 border-t border-slate-200 dark:border-slate-700 pt-3">
                      <p className="mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                        Explore without an account
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <Link
                          className="flex min-h-11 items-center justify-center rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/30 px-3 text-xs sm:text-sm font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
                          to="/practice"
                        >
                          Guest Practice
                        </Link>
                        <Link
                          className="flex min-h-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          to="/ai-tutor?local=1"
                        >
                          Offline AI Tutor
                        </Link>
                      </div>
                    </div>
                  </div>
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
