import { GoogleSignIn } from '../components/GoogleSignIn'
import React, { useState, useEffect, memo } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useStore } from '../stores/useStore'
import { authDestination } from '../utils/authDestination'
import { fetchApi } from '../utils/api'
import { setWsAuthToken } from '../services/examStationWebSocketService'
import { Lock, Mail, Sparkles, Eye, EyeOff, Shield, AlertCircle, Loader2 } from 'lucide-react'
import { SEO } from '../components/SEO'
import { Button } from '../components/ui/Button'
import { Wordmark } from '../components/landing/Wordmark'
import { StudyIllustration } from '../components/landing/StudyIllustration'

interface FieldErrors {
  email?: string
  password?: string
  confirmPassword?: string
}

const calculatePasswordStrength = (pass: string) => {
  let score = 0
  if (!pass) return score
  if (pass.length >= 8) score += 1
  if (/[a-z]/.test(pass) && /[A-Z]/.test(pass)) score += 1
  if (/[0-9]/.test(pass)) score += 1
  if (/[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/.test(pass)) score += 1
  return score
}

const AuthPage = memo(function AuthPage() {
  const [isLogin, setIsLogin] = useState(
    () => new URLSearchParams(window.location.search).get('mode') !== 'signup'
  )
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [googleBusy, setGoogleBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [slowRequest, setSlowRequest] = useState(false)
  const [demoLoading, setDemoLoading] = useState<'STUDENT' | 'ADMIN' | null>(null)
  const [authError, setAuthError] = useState('')
  const [serviceError, setServiceError] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  // MFA 2FA Challenge State
  const [isMfaChallenge, setIsMfaChallenge] = useState(false)
  const [mfaSessionToken, setMfaSessionToken] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [mfaLoading, setMfaLoading] = useState(false)
  const [mfaError, setMfaError] = useState<string | null>(null)

  const setAuth = useStore(state => state.setAuth)
  const addToast = useStore(state => state.addToast)
  const navigate = useNavigate()
  const location = useLocation()

  const from = authDestination(location.state)

  useEffect(() => {
    setFieldErrors({})
    setAuthError('')
    setShowPassword(false)
    setPassword('')
    setConfirmPassword('')
  }, [isLogin])

  useEffect(() => {
    if (!loading && !mfaLoading) {
      setSlowRequest(false)
      return
    }
    const timer = window.setTimeout(() => setSlowRequest(true), 4000)
    return () => window.clearTimeout(timer)
  }, [loading, mfaLoading])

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

  const validate = (): boolean => {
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
      } else if (!/[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/.test(password)) {
        errors.password = 'Must contain a special character'
      }
    }

    if (!isLogin && password !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match'
    }

    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault()

    if (loading || demoLoading || googleBusy) return
    setAuthError('')
    if (!validate()) {
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus()
      )
      return
    }

    setServiceError(false)
    setLoading(true)
    try {
      const endpoint = isLogin ? '/auth/login' : '/auth/register'

      const body: Record<string, string> = { email: email.trim().toLowerCase(), password }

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
  return (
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
      <div className="lh-account">
        <aside className="lh-poster">
          <StudyIllustration />
          <h2>One lesson at a time.</h2>
          <p>Keep your study path, saved lessons and test results together across devices.</p>
        </aside>
        <section aria-label="LearningHub account" className="lh-form">
          <div className="mb-5">
            <Wordmark />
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
                {isLogin ? 'Sign-in' : 'Registration'} is temporarily unavailable. Please try again
                later.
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
          {isMfaChallenge ? (
            <form
              onSubmit={handleMfaSubmit}
              className="relative z-10 space-y-6"
              data-testid="mfa-challenge-form"
            >
              <div className="text-center space-y-2 mb-2">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-900/20 flex items-center justify-center text-rose-500 shadow-inner">
                  <Shield className="w-7 h-7" />
                </div>
                <h2 className="text-xl font-black text-gray-900 dark:text-white uppercase tracking-tight">
                  Two-Factor Verification
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Enter the 6-digit code generated by your authenticator app to complete sign in.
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
                  <p
                    className="text-xs text-red-500 mt-1 flex items-center justify-center gap-1 font-bold"
                    role="alert"
                  >
                    <AlertCircle className="h-3.5 w-3.5" />
                    {mfaError}
                  </p>
                )}
              </div>

              <div className="space-y-3 pt-2">
                <Button
                  type="submit"
                  disabled={mfaCode.length !== 6 || mfaLoading}
                  isLoading={mfaLoading}
                  fullWidth
                  size="lg"
                  className="rounded-xl font-black uppercase tracking-widest text-xs py-4 bg-rose-600 hover:bg-rose-700 text-white shadow-lg shadow-rose-500/20"
                >
                  Verify & Continue
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  fullWidth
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
            </form>
          ) : (
            <>
              {!serviceError && (
                <GoogleSignIn
                  disabled={loading || Boolean(demoLoading)}
                  onBusy={busy => {
                    setGoogleBusy(busy)
                    if (busy) setAuthError('')
                  }}
                  onLogin={result => {
                    if ('mfaRequired' in result && result.mfaRequired && result.mfaSessionToken) {
                      setMfaSessionToken(result.mfaSessionToken)
                      setIsMfaChallenge(true)
                      setMfaCode('')
                      setMfaError(null)
                      return
                    }
                    if (!('user' in result) || !result.user?.id)
                      throw new Error('Unable to sign in.')
                    setAuth('', null, result.user)
                    void navigate(from, { replace: true })
                  }}
                />
              )}
              <form
                onSubmit={handleAuth}
                aria-busy={loading}
                className="relative z-10 space-y-4"
                noValidate
              >
                {authError && (
                  <p
                    role="alert"
                    className="text-sm rounded-lg bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-rose-800 dark:text-rose-200"
                  >
                    {authError}
                  </p>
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
                      className="text-xs text-red-500 mt-1 flex items-center gap-1"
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
                      aria-describedby={fieldErrors.password ? 'auth-password-error' : undefined}
                      aria-errormessage={fieldErrors.password ? 'auth-password-error' : undefined}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-0 top-1/2 -translate-y-1/2 grid place-items-center h-11 w-11 text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p
                      id="auth-password-error"
                      className="text-xs text-red-500 mt-1 flex items-center gap-1"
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
                        onClick={() => navigate('/forgot-password')}
                        className="min-h-11 py-1 text-sm font-medium text-primary-600 dark:text-primary-400 hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}
                  {!isLogin && (
                    <div className="mt-2 space-y-1.5">
                      <div className="flex gap-1 h-1">
                        {[1, 2, 3, 4].map(level => {
                          const isActive = strength >= level
                          let bgColor = 'bg-gray-200 dark:bg-gray-700'
                          if (isActive) {
                            if (strength === 1) bgColor = 'bg-red-500'
                            else if (strength === 2) bgColor = 'bg-yellow-500'
                            else if (strength === 3) bgColor = 'bg-blue-500'
                            else bgColor = 'bg-green-500'
                          }
                          return (
                            <div
                              key={level}
                              className={`flex-1 rounded-full transition-colors duration-300 ${bgColor}`}
                            />
                          )
                        })}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Use 8–128 characters with uppercase, lowercase, a number and a symbol.
                      </p>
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
                        type="password"
                        required
                        value={confirmPassword}
                        onChange={e => {
                          setConfirmPassword(e.target.value)
                          if (fieldErrors.confirmPassword)
                            setFieldErrors(prev => ({ ...prev, confirmPassword: undefined }))
                        }}
                        placeholder="Re-enter your password"
                        autoComplete="new-password"
                        className={`flex h-11 w-full min-h-[48px] rounded-xl border pl-10 pr-3 py-2 text-base sm:text-sm placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 transition-colors duration-200 ${
                          fieldErrors.confirmPassword
                            ? 'border-red-400 dark:border-red-500 focus:ring-red-500/20 focus:border-red-500 bg-red-50 dark:bg-red-900/20'
                            : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 focus:ring-primary-500/20 focus:border-primary-500'
                        }`}
                        aria-invalid={!!fieldErrors.confirmPassword}
                        aria-describedby={
                          fieldErrors.confirmPassword ? 'auth-confirm-password-error' : undefined
                        }
                        aria-errormessage={
                          fieldErrors.confirmPassword ? 'auth-confirm-password-error' : undefined
                        }
                      />
                    </div>
                    {fieldErrors.confirmPassword && (
                      <p
                        id="auth-confirm-password-error"
                        className="text-xs text-red-500 mt-1 flex items-center gap-1"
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
                  disabled={loading || googleBusy || Boolean(demoLoading)}
                  fullWidth
                  size="lg"
                  className="min-h-12 rounded-xl"
                >
                  {isLogin ? 'Sign In' : 'Create Account'}
                </Button>
              </form>

              {import.meta.env.DEV && isLogin && (
                <motion.div
                  className="mt-6 relative z-10"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.5 }}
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
                      disabled={googleBusy || demoLoading !== null}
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
                      disabled={googleBusy || demoLoading !== null}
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
                    disabled={loading || googleBusy || Boolean(demoLoading)}
                    onClick={() => {
                      const params = new URLSearchParams(location.search)
                      params.set('mode', isLogin ? 'signup' : 'login')
                      setIsLogin(!isLogin)
                      void navigate(
                        { pathname: '/auth', search: params.toString() },
                        { state: location.state, replace: true }
                      )
                    }}
                    className="min-h-11 font-semibold text-primary-600 dark:text-primary-400 hover:underline"
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    aria-label={isLogin ? 'Switch to sign up' : 'Switch to sign in'}
                  >
                    {isLogin ? 'Sign up' : 'Sign in'}
                  </motion.button>
                </p>
                <a
                  className="mt-3 flex min-h-11 items-center justify-center border-t border-slate-200 dark:border-slate-700 pt-3 text-sm font-semibold text-indigo-700 dark:text-indigo-300"
                  href="/practice"
                >
                  Practice without signing in
                </a>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
})

export default AuthPage
