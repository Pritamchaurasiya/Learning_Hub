import React, { useState, useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ShieldCheck,
  ShieldAlert,
  Search,
  Award,
  CheckCircle2,
  Clock,
  Calendar,
  User,
  BookOpen,
  Check,
  Download,
  Share2,
  RefreshCw,
} from 'lucide-react'
import { SEO } from '../components/SEO'
import AnimatedPage from '../components/AnimatedPage'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { testsAService } from '../services/testsAService'
import { scorecardPdfService } from '../services/scorecardPdfService'
import { useStore } from '../stores/useStore'

export default function VerifyScorecardPage() {
  const { code: paramCode } = useParams<{ code?: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const addToast = useStore(state => state.addToast)

  const initialCode = paramCode || searchParams.get('code') || ''
  const initialAttempt = searchParams.get('attempt') || ''

  const [inputCode, setInputCode] = useState(initialCode)
  const [inputAttempt, setInputAttempt] = useState(initialAttempt)
  const [activeCode, setActiveCode] = useState(initialCode)
  const [activeAttempt, setActiveAttempt] = useState(initialAttempt)
  const [copiedLink, setCopiedLink] = useState(false)
  const [isExportingPdf, setIsExportingPdf] = useState(false)

  useEffect(() => {
    const qCode = paramCode || searchParams.get('code') || ''
    const qAttempt = searchParams.get('attempt') || ''
    if (qCode) {
      setInputCode(qCode)
      setActiveCode(qCode)
    }
    if (qAttempt) {
      setInputAttempt(qAttempt)
      setActiveAttempt(qAttempt)
    }
  }, [paramCode, searchParams])

  const {
    data: verificationResult,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['verifyScorecard', activeCode, activeAttempt],
    queryFn: async () => {
      const trimmedCode = activeCode.trim()
      if (!trimmedCode) return null

      // Call backend verification
      try {
        const res = await testsAService.verifyScorecard({
          code: trimmedCode,
          attemptId: activeAttempt.trim() || undefined,
        })
        return res.data
      } catch (err) {
        return {
          valid: false,
          status: 'UNVERIFIED',
          message:
            err instanceof Error
              ? err.message
              : 'Could not verify this scorecard. Check your connection and try again.',
        }
      }
    },
    enabled: Boolean(activeCode.trim()),
    retry: 0,
    staleTime: 0,
    gcTime: 0,
    networkMode: 'always',
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!inputCode.trim()) return

    if (inputCode.trim() === activeCode && inputAttempt.trim() === activeAttempt) {
      void refetch()
      return
    }
    setActiveCode(inputCode.trim())
    setActiveAttempt(inputAttempt.trim())
    setSearchParams({
      code: inputCode.trim(),
      ...(inputAttempt.trim() ? { attempt: inputAttempt.trim() } : {}),
    })
  }

  const handleCopyVerificationLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
    } catch {
      addToast({ message: 'Copy the verification link from the address bar.', type: 'error' })
      return
    }
    setCopiedLink(true)
    addToast({ message: 'Verification link copied to clipboard', type: 'success' })
    setTimeout(() => setCopiedLink(false), 2000)
  }

  const handleDownloadPdf = async () => {
    if (!isValid || !verificationResult?.attempt_id) return
    setIsExportingPdf(true)
    try {
      await scorecardPdfService.downloadScorecard(
        {
          attempt_id: verificationResult.attempt_id,
          test_id: verificationResult.test_id,
          test_title: verificationResult.test_title,
          mode: verificationResult.test_mode,
          score: verificationResult.score,
          total_marks: verificationResult.total_marks,
          percentage: verificationResult.percentage,
          passed: verificationResult.passed,
          submitted_at: verificationResult.submitted_at,
          time_taken: verificationResult.time_taken_seconds,
          time_limit: verificationResult.time_limit,
          correct_count: verificationResult.correct_count,
          incorrect_count: verificationResult.incorrect_count,
          unanswered_count: verificationResult.unanswered_count,
          total_questions: verificationResult.total_questions,
          integrity_score: verificationResult.integrity_score ?? undefined,
          integrity_risk: verificationResult.integrity_risk_level ?? undefined,
          question_results: [],
        },
        verificationResult.test_title,
        { candidateName: verificationResult.candidate_name, includeRemediationPlan: false }
      )
      addToast({ message: 'Official PDF scorecard downloaded', type: 'success' })
    } catch (err) {
      addToast({
        message: err instanceof Error ? err.message : 'Could not export PDF',
        type: 'error',
      })
    } finally {
      setIsExportingPdf(false)
    }
  }

  const isValid =
    verificationResult?.valid === true && verificationResult.status === 'AUTHENTIC_VERIFIED'

  return (
    <AnimatedPage>
      <SEO
        title="Verify Academic Scorecard | LearningHub National Testing Network"
        description="Public tamper-evident cryptographic verification portal for LearningHub academic assessment scorecards and certificates."
      />

      <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto space-y-8">
          {/* Header Section */}
          <div className="text-center space-y-3">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-semibold uppercase tracking-wider shadow-xs">
              <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Cryptographic Assessment Verification Protocol
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Official Scorecard Verification Registry
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl mx-auto">
              Use the code and attempt reference on your scorecard to check the final result with
              LearningHub.
            </p>
          </div>

          {/* Verification Search Bar Card */}
          <Card className="p-6 border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md shadow-lg rounded-2xl">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 space-y-1.5">
                  <label
                    htmlFor="scorecard-code"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                  >
                    Verification Digest / Code
                  </label>
                  <div className="relative">
                    <input
                      id="scorecard-code"
                      type="text"
                      value={inputCode}
                      onChange={e => setInputCode(e.target.value)}
                      placeholder="e.g. LH-118FE82C-4BD5B272-2DB3D418-4BD5B271"
                      className="w-full px-4 py-2.5 pl-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                    />
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="scorecard-attempt"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                  >
                    Attempt Reference
                  </label>
                  <input
                    id="scorecard-attempt"
                    type="text"
                    value={inputAttempt}
                    onChange={e => setInputAttempt(e.target.value)}
                    required
                    placeholder="Attempt ID"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  The code is at the top right of your PDF. The reference is below the assessment
                  title.
                </p>
                <Button
                  type="submit"
                  disabled={isLoading || !inputCode.trim()}
                  className="w-full sm:w-auto px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl flex items-center justify-center gap-2 shadow-md shadow-indigo-500/20"
                >
                  {isLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Verifying Cryptographic Digest...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Verify Authenticity
                    </>
                  )}
                </Button>
              </div>
            </form>
          </Card>

          {/* Results Display */}
          <AnimatePresence mode="wait">
            {activeCode && !isLoading && verificationResult && (
              <motion.div
                key={activeCode + activeAttempt}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.3 }}
                className="space-y-6"
              >
                {isValid ? (
                  /* Verified Scorecard Display */
                  <div className="border border-emerald-300 dark:border-emerald-800/80 rounded-2xl bg-gradient-to-br from-emerald-50/50 via-white to-slate-50 dark:from-emerald-950/20 dark:via-slate-900 dark:to-slate-950 p-6 sm:p-8 shadow-xl relative overflow-hidden">
                    {/* Watermark Crest */}
                    <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 opacity-5 dark:opacity-10 pointer-events-none">
                      <Award className="w-64 h-64 text-emerald-600" />
                    </div>

                    {/* Seal Banner */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-3.5">
                        <div className="p-3 rounded-2xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
                          <CheckCircle2 className="w-7 h-7" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
                              Verified by LearningHub
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              Final score
                            </span>
                          </div>
                          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1">
                            Official Academic Assessment Scorecard
                          </h2>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleCopyVerificationLink}
                          className="rounded-xl flex items-center gap-1.5 text-xs"
                        >
                          {copiedLink ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Share2 className="w-3.5 h-3.5" />
                          )}
                          {copiedLink ? 'Copied' : 'Share Verification'}
                        </Button>
                        <Button
                          size="sm"
                          onClick={handleDownloadPdf}
                          disabled={isExportingPdf || !verificationResult.attempt_id}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center gap-1.5 text-xs shadow-md shadow-emerald-600/20"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {isExportingPdf ? 'Exporting...' : 'Official PDF'}
                        </Button>
                      </div>
                    </div>

                    {/* Meta Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6">
                      {/* Left: Candidate & Exam Info */}
                      <div className="space-y-4">
                        <div className="bg-white/70 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 rounded-xl p-4 space-y-3">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5" /> Candidate Information
                          </h3>
                          <div className="space-y-1">
                            <p className="text-lg font-bold text-slate-900 dark:text-white">
                              {verificationResult.candidate_name || 'Registered Candidate'}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                              Attempt Reference:{' '}
                              {verificationResult.attempt_id ||
                                activeAttempt ||
                                'Online Verified Attempt'}
                            </p>
                          </div>
                        </div>

                        <div className="bg-white/70 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 rounded-xl p-4 space-y-3">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5" /> Assessment Details
                          </h3>
                          <div className="space-y-2">
                            <div>
                              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                {verificationResult.test_title || 'Academic Assessment'}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                                Mode: {verificationResult.test_mode || 'Mock Examination'}
                              </p>
                            </div>
                            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                              <span className="flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                {verificationResult.submitted_at
                                  ? new Date(verificationResult.submitted_at).toLocaleDateString(
                                      undefined,
                                      {
                                        year: 'numeric',
                                        month: 'short',
                                        day: 'numeric',
                                      }
                                    )
                                  : 'Recently Submitted'}
                              </span>
                              {verificationResult.time_taken_seconds && (
                                <span className="flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                                  {Math.round(verificationResult.time_taken_seconds / 60)} mins
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Right: Scores & Proctoring Telemetry */}
                      <div className="space-y-4">
                        <div className="bg-white/70 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 rounded-xl p-4 space-y-3">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            <Award className="w-3.5 h-3.5" /> Performance Metrics
                          </h3>
                          <div className="grid grid-cols-2 gap-4">
                            <div className="p-3 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40">
                              <span className="text-xs font-medium text-indigo-700 dark:text-indigo-300">
                                Score Percentage
                              </span>
                              <p className="text-2xl font-black text-indigo-900 dark:text-indigo-100 mt-1">
                                {Math.round(verificationResult.percentage ?? 0)}%
                              </p>
                            </div>
                            <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40">
                              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                                Assessment Outcome
                              </span>
                              <p className="text-2xl font-black text-emerald-900 dark:text-emerald-100 mt-1">
                                {verificationResult.passed ? 'PASSED' : 'NOT PASSED'}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-800">
                          {verificationResult.integrity_risk_level ? (
                            <>Integrity Level: {verificationResult.integrity_risk_level}</>
                          ) : (
                            'No integrity data recorded.'
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Digest Box Footer */}
                    <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono [overflow-wrap:anywhere]">
                      <span>CODE: {verificationResult.verification_code || activeCode}</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-sans font-medium flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Matched with the saved result
                      </span>
                    </div>
                  </div>
                ) : (
                  /* Invalid / Tampered Alert */
                  <div className="border border-rose-300 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30 rounded-2xl p-6 sm:p-8 space-y-4 shadow-xl">
                    <div className="flex items-start gap-4">
                      <div className="p-3 rounded-2xl bg-rose-500 text-white shadow-lg shadow-rose-500/30">
                        <ShieldAlert className="w-7 h-7" />
                      </div>
                      <div className="space-y-1">
                        <h2 className="text-xl font-bold text-rose-950 dark:text-rose-100">
                          Scorecard Verification Failed
                        </h2>
                        <p className="text-sm text-rose-800 dark:text-rose-300">
                          {verificationResult.message ||
                            'The verification code provided does not match any authentic examination record or has failed cryptographic integrity validation.'}
                        </p>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-white/60 dark:bg-slate-950/60 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-900 dark:text-rose-200 space-y-2">
                      <p className="font-semibold">What to check</p>
                      <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                        <li>The verification code was miscopied or contains typing errors.</li>
                        <li>The attempt reference must match the code on the same scorecard.</li>
                        <li>Check your connection and make sure grading is complete.</li>
                      </ul>
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </AnimatedPage>
  )
}
