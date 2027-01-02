import type { GradeSnapshot } from '../utils/subjectiveGrade'
import { fetchApi } from '../utils/api'
import type {
  HistoricalShiftBenchmark,
  OfficialPyqPaper,
  PercentilePredictionResult,
} from './pyqData'

type MarkingScheme = Partial<OfficialPyqPaper['markingScheme']>
type PyqBenchmark = HistoricalShiftBenchmark & { key: string }
interface PyqCatalog {
  papers: TestA[]
  benchmarks: PyqBenchmark[]
  meta?: { total: number; page: number; limit: number; pages: number }
}

// Types aligned with Express/Prisma test engine API
export interface TestA {
  id: string
  title: string
  description: string
  exam_name: string
  exam_code: string
  country_name: string
  mode: 'practice' | 'mock' | 'timed_challenge' | 'adaptive' | 'review' | 'contest'
  difficulty: 'easy' | 'medium' | 'hard' | 'mixed' | 'adaptive'
  ai_mode?: 'no_ai' | 'ai_optional' | 'ai_required' | 'hybrid' | string
  question_source?: 'manual' | 'database' | 'import' | 'ai_generated' | 'hybrid' | string
  time_limit_minutes: number
  passing_score: number
  total_marks: number
  negative_marks_per_question: number
  question_count: number
  is_ai_generated: boolean
  is_featured: boolean
  attempt_count: number
  created_at: string
  shuffle_questions?: boolean
  shuffleQuestions?: boolean
  shuffle_options?: boolean
  shuffleOptions?: boolean
  sections?: TestSection[]
  examSlug?: string
  difficultyRating?: string
  isPYQ?: boolean
  pyqYear?: number
  pyqShift?: string
  pyqPaperName?: string
  markingScheme?: MarkingScheme
  benchmarkKey?: string
}

export interface PracticeHintData {
  hint: string
  level: number
  maxLevel: number
  penaltyPct: number
}

export interface TestSection {
  id: string
  title: string
  description?: string
  order: number
  duration_minutes?: number
  durationMinutes?: number
  is_timed?: boolean
  isTimed?: boolean
  cut_off_marks?: number
  cutOffMarks?: number
  question_count?: number
  allow_backward_navigation?: boolean
  allowBackwardNavigation?: boolean
  is_locked?: boolean
  isLocked?: boolean
  maxQuestionsToAttempt?: number
  sectionType?: 'MANDATORY' | 'OPTIONAL_CHOICE' | string
}

export interface TestQuestion {
  id: string
  text: string
  text_hi?: string
  hindi_text?: string
  question_type:
    | 'mcq'
    | 'multiple_select'
    | 'true_false'
    | 'numerical'
    | 'fill_blank'
    | 'subjective'
    | 'coding'
    | string
  type?: string
  difficulty: number
  bloom_level: string
  section_id?: string | null
  sectionId?: string | null
  options: {
    id: string
    text: string
    text_hi?: string
    order: number
    is_correct?: boolean
    isCorrect?: boolean
  }[]
  order: number
  marks: number
  explanation?: string
  explanation_hi?: string
  code_template?: string
  starter_code?: string
  language?: string
  test_cases?: Array<{
    input: string
    output: string
    explanation?: string
  }>
}

export type HistoryFilter = 'ALL' | 'PASSED' | 'FAILED' | 'WAITING'
export interface HistoryResponse {
  status: string
  data: TestAttempt[]
  topics: HistoryTopic[]
  page?: {
    total: number
    graded: number
    passed: number
    waiting: number
    pending: number
    average: number | null
    best: number | null
    trend: Array<{ id: string; percentage: number; submitted_at: string; passed: boolean }>
    next: string | null
    revision: string
  }
}

export interface HistoryTopic {
  topic: string
  correct: number
  attempts: number
}

export interface TestAttempt {
  incomplete?: boolean
  grading_status?: 'pending' | 'review' | null
  id: string
  test: string
  test_title: string
  exam_name: string
  mode: string
  status: 'not_started' | 'in_progress' | 'submitted' | 'expired' | 'abandoned'
  score: number
  total_marks: number
  percentage: number
  passed: boolean | null
  time_taken_seconds: number
  time_remaining_seconds?: number
  attempt_number: number
  answered_count?: number
  started_at: string
  submitted_at: string | null
  answers?: Array<{
    id: string
    question_id: string
    question_text: string
    question_type: string
    options?: Array<{ id: string; text: string }>
    selected_options: Array<{ id: string; text: string }>
    text_answer: string
    is_correct: boolean | null
    marks_obtained: number
    time_spent: number
    is_flagged: boolean
    is_bookmarked: boolean
    answered_at: string | null
    topic?: string
    explanation?: string
  }>
}

export interface TestResult {
  incomplete?: boolean
  gradeRevision?: number
  attempt_id: string
  test_id: string
  test_title: string
  mode: string
  score: number
  total_marks: number
  percentage: number
  passed: boolean
  time_taken: number
  time_limit: number
  correct_count: number
  incorrect_count: number
  unanswered_count: number
  is_mock?: boolean
  integrity_score?: number
  integrity_risk?: 'EXCELLENT' | 'LOW_RISK' | 'MODERATE_RISK' | 'HIGH_RISK'
  telemetry_summary?: {
    integrity_score: number
    risk_level: 'EXCELLENT' | 'LOW_RISK' | 'MODERATE_RISK' | 'HIGH_RISK'
    total_violations: number
    violation_counts: Record<string, number>
    flagged_for_review: boolean
    audit_hash?: string
    events_logged?: number
  }
  question_results: Array<{
    question_id: string
    question_text: string
    question_type: string
    options?: Array<{ id: string; text: string }>
    selected_options: Array<{ id: string; text: string }>
    correct_options: Array<{ id: string; text: string }>
    is_correct: boolean | null
    marks_obtained: number
    text_answer?: string
    ai_feedback?: string
    grading_status?: 'pending' | 'review' | 'excluded'
    explanation: string
    time_spent: number
    is_flagged: boolean
    topic?: string
    confidence?: string
    max_marks?: number
    time_spent_seconds?: number
  }>
  submitted_at?: string
  is_passed?: boolean
  max_score?: number
  passing_score?: number
  correct_answers_count?: number
  incorrect_answers_count?: number
  total_questions?: number
  time_taken_seconds?: number
  adaptive_diagnostics?: {
    finalTheta?: number
    finalSem?: number
    stoppingReason?: string
    [key: string]: unknown
  }
  telemetry_digest?: {
    integrityScore?: number
    riskLevel?: string
    tabSwitches?: number
    [key: string]: unknown
  }
}

const normalizeEnum = (value: unknown, fallback: string): string =>
  typeof value === 'string' ? value.toLowerCase() : fallback

interface RawTestData {
  exam?: { name?: string; slug?: string } | null
  examSlug?: string
  examName?: string
  examCode?: string
  countryName?: string
  timeLimit?: number
  timeLimitMinutes?: number
  passingScore?: number
  totalMarks?: number
  negativeMarksPerQuestion?: number
  negativeMarks?: number
  questionCount?: number
  isFeatured?: boolean
  attemptCount?: number
  createdAt?: string
  isPYQ?: boolean
  is_pyq?: boolean
  pyqYear?: number
  pyq_year?: number
  year?: number
  pyqShift?: string
  pyq_shift?: string
  shift?: string
  pyqPaperName?: string
  pyq_paper_name?: string
  benchmarkKey?: string
  benchmark_key?: string
  difficultyRating?: string
  markingScheme?: MarkingScheme
  marking_scheme?: MarkingScheme
  id?: string
  title?: string
  description?: string
  exam_name?: string
  exam_code?: string
  country_name?: string
  mode?: string
  difficulty?: string
  ai_mode?: string
  aiMode?: string
  question_source?: string
  questionSource?: string
  time_limit_minutes?: number
  time_limit?: number
  duration_minutes?: number
  passing_score?: number
  passing_marks?: number
  total_marks?: number
  negative_marks_per_question?: number
  negative_marks?: number
  negative_mark_value?: number
  question_count?: number
  total_questions?: number
  is_ai_generated?: boolean
  is_featured?: boolean
  attempt_count?: number
  attempts_made?: number
  created_at?: string
  shuffle_questions?: boolean
  shuffleQuestions?: boolean
  shuffle_options?: boolean
  shuffleOptions?: boolean
  sections?: Array<{
    id?: string
    title?: string
    description?: string
    order?: number
    duration_minutes?: number
    durationMinutes?: number
    is_timed?: boolean
    isTimed?: boolean
    cut_off_marks?: number
    cutOffMarks?: number
    question_count?: number
    maxQuestionsToAttempt?: number
    max_questions_to_attempt?: number
    sectionType?: string
    section_type?: string
  }>
}

export const normalizeTest = (raw: RawTestData): TestA => {
  const scheme = raw.markingScheme ?? raw.marking_scheme
  return {
    id: raw.id ?? '',
    title: raw.title ?? '',
    description: raw.description ?? '',
    exam_name: raw.exam_name ?? raw.examName ?? raw.exam?.name ?? '',
    examSlug: raw.examSlug ?? raw.exam?.slug,
    difficultyRating: raw.difficultyRating,
    exam_code: raw.exam_code ?? raw.examCode ?? raw.exam?.slug ?? '',
    country_name: raw.country_name ?? raw.countryName ?? '',
    mode: normalizeEnum(raw.mode, 'mock') as TestA['mode'],
    difficulty: normalizeEnum(raw.difficulty, 'mixed') as TestA['difficulty'],
    ai_mode: normalizeEnum(
      raw.ai_mode ?? raw.aiMode,
      raw.is_ai_generated ? 'ai_required' : 'no_ai'
    ),
    question_source: normalizeEnum(raw.question_source ?? raw.questionSource, 'database'),
    time_limit_minutes:
      raw.time_limit_minutes ??
      raw.time_limit ??
      raw.duration_minutes ??
      raw.timeLimit ??
      raw.timeLimitMinutes ??
      0,
    passing_score: raw.passing_score ?? raw.passing_marks ?? raw.passingScore ?? 0,
    total_marks: raw.total_marks ?? raw.totalMarks ?? 0,
    negative_marks_per_question:
      raw.negative_marks_per_question ??
      raw.negative_marks ??
      raw.negative_mark_value ??
      raw.negativeMarks ??
      raw.negativeMarksPerQuestion ??
      0,
    question_count: raw.question_count ?? raw.total_questions ?? raw.questionCount ?? 0,
    is_ai_generated: raw.is_ai_generated ?? false,
    is_featured: raw.is_featured ?? raw.isFeatured ?? false,
    attempt_count: raw.attempt_count ?? raw.attempts_made ?? raw.attemptCount ?? 0,
    isPYQ: Boolean(raw.isPYQ ?? raw.is_pyq),
    pyqYear: raw.pyqYear ?? raw.pyq_year ?? raw.year,
    pyqShift: raw.pyqShift ?? raw.pyq_shift ?? raw.shift,
    pyqPaperName: raw.pyqPaperName ?? raw.pyq_paper_name,
    markingScheme: scheme,
    benchmarkKey: raw.benchmarkKey ?? raw.benchmark_key ?? scheme?.benchmarkKey,
    created_at: raw.created_at ?? raw.createdAt ?? new Date(0).toISOString(),
    shuffle_questions: raw.shuffle_questions ?? raw.shuffleQuestions ?? false,
    shuffleQuestions: raw.shuffleQuestions ?? raw.shuffle_questions ?? false,
    shuffle_options: raw.shuffle_options ?? raw.shuffleOptions ?? false,
    shuffleOptions: raw.shuffleOptions ?? raw.shuffle_options ?? false,
    sections: Array.isArray(raw.sections)
      ? raw.sections.map(s => ({
          id: s.id ?? '',
          title: s.title ?? '',
          description: s.description ?? '',
          order: s.order ?? 1,
          duration_minutes: s.duration_minutes ?? s.durationMinutes,
          durationMinutes: s.durationMinutes ?? s.duration_minutes,
          is_timed: s.is_timed ?? s.isTimed ?? false,
          isTimed: s.isTimed ?? s.is_timed ?? false,
          cut_off_marks: s.cut_off_marks ?? s.cutOffMarks,
          cutOffMarks: s.cutOffMarks ?? s.cut_off_marks,
          question_count: s.question_count ?? 0,
          maxQuestionsToAttempt: s.maxQuestionsToAttempt ?? s.max_questions_to_attempt,
          sectionType: s.sectionType ?? s.section_type ?? 'MANDATORY',
        }))
      : undefined,
  }
}

const normalizeAttemptStatus = (rawStatus: unknown): TestAttempt['status'] => {
  const status = normalizeEnum(rawStatus, 'not_started')

  if (status === 'completed' || status === 'submitted') return 'submitted'
  if (status === 'timeout' || status === 'expired') return 'expired'
  if (status === 'abandoned') return 'abandoned'
  if (status === 'in_progress') return 'in_progress'
  return 'not_started'
}

interface RawAttemptData {
  incomplete?: boolean
  grading_status?: TestAttempt['grading_status']
  id?: string
  test_id?: string
  test_title?: string
  test?: string | { title?: string }
  exam_name?: string
  mode?: string
  status?: string
  score?: number
  total_marks?: number
  totalPoints?: number
  percentage?: number
  passed?: boolean | null
  time_taken_seconds?: number
  time_remaining_seconds?: number
  timeTaken?: number
  attempt_number?: number
  attemptNumber?: number
  answered_count?: number
  started_at?: string
  startedAt?: string
  submitted_at?: string | null
  completedAt?: string | null
  answers?: TestAttempt['answers']
}

const normalizeAttempt = (raw: RawAttemptData): TestAttempt => ({
  id: raw.id ?? '',
  test: typeof raw.test === 'string' ? raw.test : (raw.test_id ?? ''),
  test_title:
    raw.test_title ?? (typeof raw.test === 'object' ? raw.test?.title : undefined) ?? 'Test',
  exam_name: raw.exam_name ?? '',
  mode: normalizeEnum(raw.mode, 'mock'),
  status: normalizeAttemptStatus(raw.status),
  incomplete: raw.incomplete,
  grading_status: raw.grading_status,
  score: raw.score ?? 0,
  total_marks: raw.total_marks ?? raw.totalPoints ?? 0,
  percentage:
    raw.percentage ??
    ((raw.total_marks ?? raw.totalPoints)
      ? ((raw.score ?? 0) * 100) / (raw.total_marks ?? raw.totalPoints ?? 1)
      : (raw.score ?? 0)),
  passed: raw.passed ?? null,
  time_taken_seconds: raw.time_taken_seconds ?? raw.timeTaken ?? 0,
  attempt_number: raw.attempt_number ?? raw.attemptNumber ?? 1,
  answered_count: raw.answered_count,
  time_remaining_seconds: raw.time_remaining_seconds,
  started_at: raw.started_at ?? raw.startedAt ?? new Date(0).toISOString(),
  submitted_at: raw.submitted_at ?? raw.completedAt ?? null,
  answers: raw.answers,
})

type QuestionResult = TestResult['question_results'][number]
interface RawQuestionResult extends Partial<QuestionResult> {
  questionId?: string
  questionText?: string
  questionType?: string
  selectedOptions?: QuestionResult['selected_options']
  correctOptions?: QuestionResult['correct_options']
  selected_option_id?: string
  correct_option_id?: string
  isCorrect?: boolean | null
  marksObtained?: number
  timeSpent?: number
  isFlagged?: boolean
  aiFeedback?: string
  textAnswer?: string
}

interface RawResultData {
  incomplete?: boolean
  status?: string
  adaptive_diagnostics?: TestResult['adaptive_diagnostics']
  attempt_id?: string
  attemptId?: string
  id?: string
  test_id?: string
  testId?: string
  test?: { id?: string; title?: string; mode?: string; totalMarks?: number; timeLimit?: number }
  test_title?: string
  testTitle?: string
  mode?: string
  score?: number
  total_marks?: number
  totalPoints?: number
  percentage?: number
  passed?: boolean
  time_taken?: number
  timeTaken?: number
  time_taken_seconds?: number
  time_limit?: number
  timeLimit?: number
  correct_count?: number
  correctCount?: number
  incorrect_count?: number
  incorrectCount?: number
  unanswered_count?: number
  unansweredCount?: number
  integrity_score?: number
  integrityScore?: number
  integrity_risk?: 'EXCELLENT' | 'LOW_RISK' | 'MODERATE_RISK' | 'HIGH_RISK'
  integrityRisk?: 'EXCELLENT' | 'LOW_RISK' | 'MODERATE_RISK' | 'HIGH_RISK'
  telemetry_summary?: TestResult['telemetry_summary']
  telemetrySummary?: TestResult['telemetry_summary']
  question_results?: RawQuestionResult[]
  questionResults?: RawQuestionResult[]
}

const normalizeAttemptResult = (raw: RawResultData): TestResult => {
  const rawQuestionResults = Array.isArray(raw.question_results)
    ? raw.question_results
    : Array.isArray(raw.questionResults)
      ? raw.questionResults
      : []

  const questionResults: TestResult['question_results'] = rawQuestionResults.map(question => ({
    question_id: question.question_id ?? question.questionId ?? '',
    question_text: question.question_text ?? question.questionText ?? '',
    question_type: question.question_type ?? question.questionType ?? 'mcq',
    options: question.options,
    selected_options:
      question.selected_options ??
      question.selectedOptions ??
      (question.selected_option_id ? [{ id: question.selected_option_id, text: '' }] : []),
    correct_options:
      question.correct_options ??
      question.correctOptions ??
      (question.correct_option_id ? [{ id: question.correct_option_id, text: '' }] : []),
    is_correct: question.is_correct ?? question.isCorrect ?? null,
    marks_obtained: question.marks_obtained ?? question.marksObtained ?? 0,
    explanation: question.explanation ?? '',
    time_spent: question.time_spent ?? question.timeSpent ?? 0,
    is_flagged: question.is_flagged ?? question.isFlagged ?? false,
    topic: question.topic,
    confidence: question.confidence,
    ai_feedback: question.ai_feedback ?? question.aiFeedback,
    grading_status: question.grading_status,
    max_marks: question.max_marks,
    text_answer: question.text_answer ?? question.textAnswer,
  }))

  return {
    attempt_id: raw.attempt_id ?? raw.attemptId ?? raw.id ?? '',
    test_id:
      raw.test_id ?? raw.testId ?? (typeof raw.test === 'object' ? raw.test?.id : undefined) ?? '',
    test_title:
      raw.test_title ??
      raw.testTitle ??
      (typeof raw.test === 'object' ? raw.test?.title : undefined) ??
      'Test',
    mode: normalizeEnum(
      raw.mode ?? (typeof raw.test === 'object' ? raw.test?.mode : undefined),
      'mock'
    ),
    score: raw.score ?? 0,
    total_marks:
      raw.total_marks ??
      raw.totalPoints ??
      (typeof raw.test === 'object' ? raw.test?.totalMarks : undefined) ??
      0,
    percentage: raw.percentage ?? 0,
    passed: raw.passed ?? false,
    time_taken: raw.time_taken ?? raw.timeTaken ?? raw.time_taken_seconds ?? 0,
    time_limit:
      raw.time_limit ??
      raw.timeLimit ??
      (typeof raw.test === 'object' ? raw.test?.timeLimit : undefined) ??
      0,
    correct_count:
      raw.correct_count ?? raw.correctCount ?? questionResults.filter(q => q.is_correct).length,
    incorrect_count:
      raw.incorrect_count ??
      raw.incorrectCount ??
      questionResults.filter(
        q => q.is_correct === false && (q.selected_options.length > 0 || q.text_answer?.trim())
      ).length,
    unanswered_count:
      raw.unanswered_count ??
      raw.unansweredCount ??
      questionResults.filter(q => q.selected_options.length === 0 && !q.text_answer?.trim()).length,
    adaptive_diagnostics: raw.adaptive_diagnostics,
    incomplete: raw.incomplete,
    integrity_score: raw.integrity_score ?? raw.integrityScore,
    integrity_risk: raw.integrity_risk ?? raw.integrityRisk,
    telemetry_summary: raw.telemetry_summary ?? raw.telemetrySummary,
    question_results: questionResults,
  }
}

export const testsAService = {
  // Retrieve Official PYQ Papers and Historical Shift Benchmarks
  getPyqCatalog: async (
    params?: {
      exam?: string
      year?: string | number
      shift?: string
      difficulty?: string
      search?: string
      page?: number
      limit?: number
    },
    signal?: AbortSignal
  ): Promise<{ status: string; data: PyqCatalog }> => {
    let queryStr = ''
    if (params) {
      const searchParams = new URLSearchParams()
      if (params.exam && params.exam !== 'all') searchParams.set('exam', params.exam)
      if (params.year && params.year !== 'all') searchParams.set('year', String(params.year))
      if (params.shift && params.shift !== 'all') searchParams.set('shift', params.shift)
      if (params.difficulty && params.difficulty !== 'all')
        searchParams.set('difficulty', params.difficulty)
      if (params.search && params.search.trim()) searchParams.set('search', params.search.trim())
      if (params.page) searchParams.set('page', String(params.page))
      if (params.limit) searchParams.set('limit', String(params.limit))
      const qs = searchParams.toString()
      if (qs) queryStr = `?${qs}`
    }

    const response = await fetchApi<{
      status?: string
      data:
        | RawTestData[]
        | { papers?: RawTestData[]; benchmarks?: PyqBenchmark[]; meta?: PyqCatalog['meta'] }
    }>(`/tests/pyq/catalog${queryStr}`, { bypassCache: true, signal })
    const payload = Array.isArray(response.data) ? { papers: response.data } : response.data
    if (response.status === 'error' || !Array.isArray(payload?.papers)) {
      throw new Error('Could not load practice papers')
    }
    return {
      status: 'success',
      data: {
        papers: payload.papers.map(normalizeTest),
        benchmarks: payload.benchmarks ?? [],
        meta: payload.meta,
      },
    }
  },

  // Retrieve Progressive Socratic Hint for Practice Assessment
  getPracticeHint: (
    testId: string,
    questionId: string,
    currentLevel = 0
  ): Promise<{
    status: string
    data: {
      hint: string
      level: number
      maxLevel: number
      penaltyPct: number
    }
  }> => {
    return fetchApi(`/tests/${testId}/practice/hint`, {
      method: 'POST',
      body: JSON.stringify({ questionId, currentLevel }),
    })
      .then(res => ({
        status: res.status ?? 'success',
        data: res.data as {
          hint: string
          level: number
          maxLevel: number
          penaltyPct: number
        },
      }))
      .catch(() => {
        const fallbackHints = [
          'Deconstruct the question: identify known parameters, given constraints, and the target output variable.',
          'Recall the foundational physical/mathematical principle or algorithmic invariant governing these entities.',
          'Formulate the governing equation or intermediate transformation step, then verify dimensional and sign consistency.',
        ]
        const nextLevel = Math.min(Math.max(currentLevel + 1, 1), 3)
        return {
          status: 'success',
          data: {
            hint: fallbackHints[nextLevel - 1] || fallbackHints[0],
            level: nextLevel,
            maxLevel: 3,
            penaltyPct: nextLevel * 10,
          },
        }
      })
  },

  // Calculate shift percentile, estimated AIR, and category cutoffs
  getPyqPercentilePrediction: async (rawScore: number, benchmarkKey: string) => {
    const response = await fetchApi<{ status?: string; data?: PercentilePredictionResult }>(
      '/tests/pyq/predict-percentile',
      { method: 'POST', body: JSON.stringify({ rawScore, benchmarkKey }) }
    ).catch(() => null)
    if (response?.data) return { status: response.status ?? 'success', data: response.data }
    const { calculateShiftPercentileLocally } = await import('./pyqData')
    return { status: 'success', data: calculateShiftPercentileLocally(rawScore, benchmarkKey) }
  },

  // Get all tests with optional filters
  getTests: (filters?: {
    maxMinutes?: number
    signal?: AbortSignal
    page?: number
    limit?: number
    exam?: string
    examId?: string
    subjectId?: string
    subjectIds?: string[]
    includeGeneral?: boolean
    mode?: string
    difficulty?: string
    ai_mode?: string
    question_source?: string
    country?: string
    countryId?: string
    search?: string
  }) => {
    const params = new URLSearchParams()
    if (filters?.page) params.set('page', String(filters.page))
    if (filters?.maxMinutes) params.set('maxMinutes', String(filters.maxMinutes))
    if (filters?.limit) params.set('limit', String(filters.limit))
    if (filters?.examId) params.append('examId', filters.examId)
    if (filters?.exam) params.append('exam', filters.exam)
    if (filters?.countryId) params.append('countryId', filters.countryId)
    if (filters?.subjectId) params.append('subjectId', filters.subjectId)
    if (filters?.subjectIds && filters.subjectIds.length > 0) {
      params.append('subjectIds', filters.subjectIds.join(','))
    }
    if (filters?.includeGeneral !== undefined) {
      params.append('includeGeneral', String(filters.includeGeneral))
    }
    if (filters?.mode) params.append('mode', filters.mode)
    if (filters?.difficulty) params.append('difficulty', filters.difficulty)
    if (filters?.ai_mode) params.append('ai_mode', filters.ai_mode)
    if (filters?.question_source) params.append('question_source', filters.question_source)
    if (filters?.country) params.append('country', filters.country)
    if (filters?.search) params.append('search', filters.search)

    const queryString = params.toString()
    const url = `/tests${queryString ? `?${queryString}` : ''}`

    const request = filters?.signal ? fetchApi(url, { signal: filters.signal }) : fetchApi(url)
    return request.then(res => {
      const records = Array.isArray(res.data) ? res.data : res.data?.results
      if (!Array.isArray(records)) throw new Error('Invalid test catalog response')
      return {
        status: res.status ?? 'success',
        data: records.map(normalizeTest) as TestA[],
        ...(res.meta ? { hasNext: res.meta.hasNext === true, total: Number(res.meta.total) } : {}),
      }
    })
  },

  // Get single test details with questions
  getTest: (testId: string) =>
    fetchApi(`/tests/${testId}`).then(res => {
      const quiz = res.data?.quiz ?? res.data ?? {}
      return {
        status: res.status ?? 'success',
        data: normalizeTest(quiz),
      }
    }) as Promise<{ status: string; data: TestA }>,

  // Generate a new test (with AI policy support: NO_AI, AI_OPTIONAL, AI_REQUIRED, HYBRID)
  generateTest: (config: {
    topic: string
    difficulty?: string
    count?: number
    mode?: string
    ai_mode?: 'NO_AI' | 'AI_OPTIONAL' | 'AI_REQUIRED' | 'HYBRID' | string
    question_source?: 'MANUAL' | 'DATABASE' | 'IMPORT' | 'AI_GENERATED' | 'HYBRID' | string
    time_limit?: number
  }) =>
    fetchApi('/ai/generate-test', {
      method: 'POST',
      body: JSON.stringify(config),
    })
      .then(res => {
        const data = res.data ?? {}
        return {
          status: res.status ?? 'success',
          data: normalizeTest(data),
        }
      })
      .catch(() => {
        // AI unavailable: return empty test when NO_AI mode, else re-throw friendly error
        if (config.ai_mode === 'NO_AI') {
          return {
            status: 'success' as const,
            data: {
              id: '',
              title: '',
              description: '',
              exam_name: '',
              exam_code: '',
              country_name: '',
              mode: 'practice' as const,
              difficulty: 'mixed' as const,
              ai_mode: 'NO_AI',
              question_source: 'MANUAL',
              time_limit_minutes: config.time_limit ?? 15,
              passing_score: 60,
              total_marks: 0,
              negative_marks_per_question: 0,
              question_count: 0,
              is_ai_generated: false,
              is_featured: false,
              attempt_count: 0,
              created_at: new Date().toISOString(),
            },
          }
        }
        throw new Error(
          'AI test generation unavailable. Please select NO_AI mode or try again later.'
        )
      }) as Promise<{ status: string; data: TestA }>,

  // Manually create a test with custom questions
  createTest: (payload: {
    title: string
    description?: string
    timeLimit?: number
    passingScore?: number
    maxAttempts?: number
    mode?: string
    difficulty?: string
    totalMarks?: number
    negativeMarks?: number
    isPublished?: boolean
    shuffleQuestions?: boolean
    shuffleOptions?: boolean
    questions?: Array<{
      text: string
      type?: string
      difficulty?: number
      bloomLevel?: string
      points?: number
      explanation?: string
      topic?: string
      tags?: string[]
      options: Array<{
        text: string
        isCorrect: boolean
        explanation?: string
        order?: number
      }>
    }>
  }) =>
    fetchApi('/tests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then(res => ({
      status: res.status ?? 'success',
      data: normalizeTest(res.data ?? {}),
    })) as Promise<{ status: string; data: TestA }>,

  // Persist a section lock on the server before updating local UI state.
  lockSection: (testId: string, sectionId: string, attemptId: string, draftRevision: number) =>
    fetchApi(`/tests/${encodeURIComponent(testId)}/lock-section`, {
      method: 'POST',
      body: JSON.stringify({
        section_id: sectionId,
        attempt_id: attemptId,
        draft_revision: draftRevision,
      }),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data as {
        locked: boolean
        section_id: string
        attempt_id: string
        locked_section_ids: string[]
        draft_revision: number
      },
    })) as Promise<{
      status: string
      data: {
        locked: boolean
        section_id: string
        attempt_id: string
        locked_section_ids: string[]
        draft_revision: number
      }
    }>,

  // Start a test attempt
  startTest: (testId: string, resumeAttemptId?: string) =>
    fetchApi(`/tests/${testId}/start`, {
      method: 'POST',
      body: JSON.stringify({ resume_attempt_id: resumeAttemptId }),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })) as Promise<{
      status: string
      data: {
        attemptId?: string
        attempt_id?: string
        draft_revision?: number
        test_title?: string
        adaptive?: import('../stores/types').AdaptiveProgress
        questions?: TestQuestion[]
        answers?: Record<string, string | string[]>
        mode?: string
        time_limit?: number
        time_remaining_seconds?: number
        sections?: TestSection[]
        locked_section_ids?: string[]
        isPYQ?: boolean
        pyqYear?: number
        pyqShift?: string
        pyqPaperName?: string
        markingScheme?: MarkingScheme
        benchmarkKey?: string
      }
    }>,

  // Autosave an answer during test (uses inline route in routes/index.ts)
  autosaveAnswer: (testId: string, questionId: string, optionId: string, attemptId?: string) =>
    fetchApi(`/tests/${testId}/autosave`, {
      method: 'POST',
      body: JSON.stringify({ answers: { [questionId]: optionId }, attempt_id: attemptId }),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })) as Promise<{ status: string; data: { saved: boolean } }>,

  // Patch semantics: absent questions retain their value, [] explicitly clears one.
  batchAutosave: (
    testId: string,
    answers: Record<string, string | string[]>,
    attemptId?: string,
    lockedSectionIds?: string[],
    keepalive = false,
    draftRevision?: number
  ) =>
    fetchApi(`/tests/${testId}/autosave`, {
      method: 'POST',
      ...(keepalive ? { keepalive: true } : {}),
      body: JSON.stringify({
        answers,
        attempt_id: attemptId,
        locked_section_ids: lockedSectionIds,
        draft_revision: draftRevision,
      }),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })) as Promise<{
      status: string
      data: {
        saved: boolean
        draft_revision?: number
        saved_count: number
        ignored_count: number
        attempt_id: string
      }
    }>,

  getRemainingTime: (testId: string) =>
    fetchApi<{ data: { remainingSeconds: number } }>(`/tests/${encodeURIComponent(testId)}/time`, {
      bypassCache: true,
      cache: 'no-store',
    }),

  // Submit test
  submitTest: (
    testId: string,
    answers: Record<string, string | string[]>,
    timeTaken: number,
    attemptId: string,
    confidences?: Record<string, string>,
    violations?: Array<{ type: string; timestamp: number; details?: string }>,
    draftRevision?: number
  ) =>
    fetchApi(`/tests/${testId}/submit`, {
      method: 'POST',
      body: JSON.stringify({
        answers,
        timeTaken,
        attempt_id: attemptId,
        confidences,
        violations,
        draft_revision: draftRevision,
      }),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })) as Promise<{ status: string; data: TestResult }>,

  // Send periodic or final assessment telemetry audit log
  sendTelemetry: (
    testId: string,
    attemptId: string,
    violations: Array<{ type: string; timestamp: number; details?: string }>
  ) =>
    fetchApi(`/tests/${testId}/telemetry`, {
      method: 'POST',
      body: JSON.stringify({ attempt_id: attemptId, violations }),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })),

  // Get test result
  getResult: (testId: string) =>
    fetchApi(`/tests/${testId}/result`).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })) as Promise<{ status: string; data: TestResult }>,

  // Get user's test attempts
  getAttempts: (limit?: number, examId?: string) => {
    const params = new URLSearchParams()
    if (limit) params.set('limit', String(limit))
    if (examId) params.set('examId', examId)
    return fetchApi(params.size ? `/tests/attempts?${params}` : '/tests/attempts', {
      bypassCache: true,
    }).then(res => {
      const data = res.data ?? res
      const results = Array.isArray(data) ? data : (data?.results ?? data?.data ?? [])
      return {
        status: res.status ?? 'success',
        data: Array.isArray(results) ? results.map(normalizeAttempt) : [],
      }
    }) as Promise<{ status: string; data: TestAttempt[] }>
  },

  // Reuse a page only for an unchanged grading poll on that exact query key.
  getMyResults: async (
    signal?: AbortSignal,
    options?: { view: HistoryFilter; after?: string; previous?: HistoryResponse }
  ): Promise<HistoryResponse> => {
    const params = new URLSearchParams({ insights: 'true' })
    if (options) {
      params.set('pageSize', '12')
      params.set('view', options.view)
      if (options.after) params.set('after', options.after)
      if (
        options.previous?.page?.pending &&
        !options.previous.data.some(a => a.status === 'in_progress')
      )
        params.set('revision', options.previous.page.revision)
    }
    const res = await fetchApi(`/tests/attempts?${params}`, { bypassCache: true, signal })
    const data = res.data ?? res
    if (data?.unchanged && options?.previous) return options.previous
    const results = Array.isArray(data) ? data : (data?.results ?? data?.data ?? [])
    return {
      status: res.status ?? 'success',
      topics: Array.isArray(data?.topics) ? data.topics : [],
      data: Array.isArray(results) ? results.map(normalizeAttempt) : [],
      page: data?.page,
    }
  },

  // Get specific attempt detail
  getAttempt: (attemptId: string) =>
    fetchApi(`/tests/attempts/${attemptId}`, { bypassCache: true }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })) as Promise<{ status: string; data: TestAttempt }>,

  getGradeSnapshot: async (attemptId: string, signal: AbortSignal) => {
    const response = await fetchApi<{ data: GradeSnapshot }>(
      `/tests/attempts/${encodeURIComponent(attemptId)}/grades`,
      { bypassCache: true, signal }
    )
    return response.data
  },

  getAttemptResult: async (attemptId: string) => {
    const { data, status } = await fetchApi<{ data?: RawResultData; status?: string }>(
      `/tests/attempts/${encodeURIComponent(attemptId)}`,
      { bypassCache: true }
    )
    // Do not turn pending grades, missing results or another attempt into a zero score.
    const state = data?.status?.toLowerCase()
    const incomplete = state === 'abandoned' && data?.incomplete === true
    if (
      !data ||
      status === 'error' ||
      (!incomplete && state && !['completed', 'submitted', 'timeout', 'expired'].includes(state)) ||
      (!incomplete && !Number.isFinite(data.score)) ||
      (data.attempt_id ?? data.attemptId ?? data.id) !== attemptId
    ) {
      throw new Error('Your result is not available yet. Please try again.')
    }
    const result = normalizeAttemptResult(data)
    if (!incomplete && result.mode === 'adaptive' && !result.question_results.length) {
      throw new Error('Your question review is still being prepared. Please try again.')
    }
    return { status: status ?? 'success', data: result }
  },

  // List all available tests
  listTests: () =>
    fetchApi('/tests').then(res => {
      const tests = Array.isArray(res.data) ? res.data : (res.data?.results ?? [])
      return {
        status: res.status ?? 'success',
        data: tests.map(normalizeTest),
      }
    }) as Promise<{ status: string; data: TestA[] }>,

  // Bookmark a question for revision
  bookmarkQuestion: (questionId: string, notes?: string) =>
    fetchApi('/tests/bookmarks', {
      method: 'POST',
      body: JSON.stringify({ question_id: questionId, notes }),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })) as Promise<{ status: string; data: unknown }>,

  // Remove a question bookmark
  removeBookmark: (questionId: string) =>
    fetchApi(`/tests/bookmarks/${questionId}`, {
      method: 'DELETE',
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })) as Promise<{ status: string; data: unknown }>,

  // Download test bundle for offline access
  getOfflineBundle: (testId: string) =>
    fetchApi(`/tests/${testId}/offline-bundle`).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })),

  // Submit and reconcile offline test attempt
  submitOfflineSync: (
    testId: string,
    payload: {
      bundleId: string
      attemptId: string
      answers: Record<string, string | string[]>
      confidences: Record<string, string>
      timesSpent: Record<string, number>
      clientStartedAt: string
      clientCompletedAt: string
      totalElapsedSeconds: number
      bundleSignature: string
      checksum: string
    }
  ) =>
    fetchApi(`/tests/${testId}/offline-sync`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })),

  // Submit single adaptive step and fetch next question
  submitAdaptiveStep: (
    testId: string,
    payload: {
      attempt_id: string
      question_id: string
      selected_option_id: string | string[]
      confidence?: string
      time_spent_seconds?: number
      draft_revision?: number
    }
  ) =>
    fetchApi(`/tests/${testId}/adaptive/step`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })),

  // Diagnose conceptual misconception with Socratic AI
  diagnoseMisconception: (payload: {
    question_text: string
    selected_option_text: string
    correct_option_text: string
    topic?: string
  }) =>
    fetchApi('/tests/diagnose-misconception', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })),

  // High precision clock synchronization for contests
  getTimeSync: () =>
    fetchApi('/contests/time/sync').then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })),

  // Log proctoring security events (tab-switch, fullscreen exit, blur)
  logProctorEvent: (contestId: string, eventType: string, metadata?: Record<string, unknown>) =>
    fetchApi(`/contests/${contestId}/proctor-event`, {
      method: 'POST',
      body: JSON.stringify({ event_type: eventType, metadata }),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })),

  // Request or retrieve a grade for a submitted subjective response
  gradeSubjectiveAnswer: (
    testId: string,
    payload: {
      questionId: string
      testResultId?: string
      answerText?: string
    }
  ) =>
    fetchApi(`/tests/${testId}/grade-subjective`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })),

  // Verify an official academic scorecard via cryptographic checksum
  verifyScorecard: (payload: { code: string; attemptId?: string }) =>
    fetchApi(
      `/tests/verify-scorecard?code=${encodeURIComponent(payload.code)}${payload.attemptId ? `&attempt=${encodeURIComponent(payload.attemptId)}` : ''}`,
      { bypassCache: true, cache: 'no-store' }
    ).then(res => ({
      status: res.status ?? 'success',
      data: res.data,
    })),
}

export default testsAService
