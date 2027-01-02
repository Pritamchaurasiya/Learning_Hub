import type { GradeSnapshot } from '../utils/subjectiveGrade'
import { fetchApi } from '../utils/api'
import {
  OFFICIAL_PYQ_PAPERS,
  OFFICIAL_HISTORICAL_BENCHMARKS,
  calculateShiftPercentileLocally,
  type PercentilePredictionResult,
} from './pyqData'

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
  isPYQ?: boolean
  pyqYear?: number
  pyqShift?: string
  pyqPaperName?: string
  markingScheme?: any
  benchmarkKey?: string
  examSlug?: string
  difficultyRating?: string
  tags?: string[]
  isTechOnly?: boolean
  instructions?: string[] | string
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
    options?: Array<{ id: string; text: string; [key: string]: any }>
  }>
  submitted_at?: string
  is_passed?: boolean
  max_score?: number
  passing_score?: number
  correct_answers_count?: number
  incorrect_answers_count?: number
  total_questions?: number
  time_taken_seconds?: number
  adaptive_diagnostics?: { finalTheta?: number; [key: string]: any }
  telemetry_digest?: {
    integrityScore?: number
    riskLevel?: string
    tabSwitches?: number
    [key: string]: any
  }
}

const normalizeEnum = (value: unknown, fallback: string): string =>
  typeof value === 'string' ? value.toLowerCase() : fallback

interface RawTestData {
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
  }>
}

export const normalizeTest = (raw: RawTestData): TestA => {
  const r = raw as any
  return {
    id: raw.id ?? '',
    title: raw.title ?? '',
    description: raw.description ?? '',
    exam_name: raw.exam_name ?? '',
    exam_code: raw.exam_code ?? '',
    country_name: raw.country_name ?? '',
    mode: normalizeEnum(raw.mode, 'mock') as TestA['mode'],
    difficulty: normalizeEnum(raw.difficulty, 'mixed') as TestA['difficulty'],
    ai_mode: normalizeEnum(raw.ai_mode ?? raw.aiMode, 'no_ai'),
    question_source: normalizeEnum(raw.question_source ?? raw.questionSource, 'database'),
    time_limit_minutes: raw.time_limit_minutes ?? raw.time_limit ?? raw.duration_minutes ?? 0,
    passing_score: raw.passing_score ?? raw.passing_marks ?? 0,
    total_marks: raw.total_marks ?? 0,
    negative_marks_per_question:
      raw.negative_marks_per_question ?? raw.negative_marks ?? raw.negative_mark_value ?? 0,
    question_count: raw.question_count ?? raw.total_questions ?? 0,
    is_ai_generated: raw.is_ai_generated ?? false,
    is_featured: raw.is_featured ?? false,
    attempt_count: raw.attempt_count ?? raw.attempts_made ?? 0,
    isPYQ: Boolean(r.isPYQ ?? r.is_pyq ?? false),
    pyqYear: r.pyqYear ?? r.pyq_year,
    pyqShift: r.pyqShift ?? r.pyq_shift,
    pyqPaperName: r.pyqPaperName ?? r.pyq_paper_name,
    markingScheme: r.markingScheme ?? r.marking_scheme,
    benchmarkKey: r.benchmarkKey ?? r.benchmark_key ?? r.markingScheme?.benchmarkKey,
    examSlug: r.examSlug ?? r.exam_slug ?? r.exam?.slug,
    difficultyRating: r.difficultyRating ?? r.difficulty_rating,
    created_at: raw.created_at ?? new Date(0).toISOString(),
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
          maxQuestionsToAttempt:
            (s as any).maxQuestionsToAttempt ?? (s as any).max_questions_to_attempt,
          sectionType: (s as any).sectionType ?? (s as any).section_type ?? 'MANDATORY',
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
  percentage: raw.percentage ?? 0,
  passed: raw.passed ?? null,
  time_taken_seconds: raw.time_taken_seconds ?? raw.timeTaken ?? 0,
  attempt_number: raw.attempt_number ?? raw.attemptNumber ?? 1,
  answered_count: raw.answered_count,
  started_at: raw.started_at ?? raw.startedAt ?? new Date(0).toISOString(),
  submitted_at: raw.submitted_at ?? raw.completedAt ?? null,
  answers: raw.answers,
})

type QuestionResult = TestResult['question_results'][number]
interface RawQuestionResult extends Partial<QuestionResult> {
  question_id?: string
  question_text?: string
  question_type?: string
  questionId?: string
  questionText?: string
  questionType?: string
  options?: QuestionResult['options']
  selected_options?: QuestionResult['selected_options']
  selected_option_id?: string
  selectedOptions?: QuestionResult['selected_options']
  correct_options?: QuestionResult['correct_options']
  correct_option_id?: string
  correctOptions?: QuestionResult['correct_options']
  is_correct?: boolean | null
  isCorrect?: boolean | null
  marks_obtained?: number
  marksObtained?: number
  explanation?: string
  time_spent?: number
  timeSpent?: number
  is_flagged?: boolean
  isFlagged?: boolean
  ai_feedback?: string
  aiFeedback?: string
  grading_status?: QuestionResult['grading_status']
  max_marks?: number
  text_answer?: string
  textAnswer?: string
  topic?: string
  confidence?: string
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
  telemetry_summary?: any
  telemetrySummary?: any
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
      questionResults.filter(q => q.is_correct === false).length,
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

const FALLBACK_TESTS: TestA[] = [
  {
    id: 'test-upsc-prelims-gs1',
    title: 'UPSC Civil Services Prelims All-India Mock (GS Paper 1)',
    description:
      'Complete 100-question simulation matching UPSC pattern: Indian Polity & Governance, Modern History, Physical & Indian Geography, Economy, Ecology & Biodiversity, and Current Affairs.',
    exam_name: 'UPSC Civil Services',
    exam_code: 'UPSC-CSE-PRE-GS1',
    country_name: 'India',
    mode: 'mock',
    difficulty: 'hard',
    time_limit_minutes: 120,
    passing_score: 45,
    total_marks: 200,
    negative_marks_per_question: 0.66,
    question_count: 100,
    is_ai_generated: false,
    is_featured: true,
    attempt_count: 12480,
    created_at: '2026-01-10T00:00:00Z',
    tags: ['UPSC', 'Civil Services', 'IAS/IPS', 'GS Paper 1', 'Indian Polity', 'Geography'],
    instructions: [
      'Total duration: 120 minutes (2 hours).',
      'Total questions: 100 multiple choice questions.',
      'Each question carries 2 marks.',
      'Negative marking: 1/3rd (0.66 marks) will be deducted for each incorrect response.',
      'No marks deducted for unattempted questions.',
    ],
  },
  {
    id: 'test-ssc-cgl-tier1-full',
    title: 'SSC CGL Tier-1 Comprehensive All-India Mock Test',
    description:
      '100-question CBT simulation strictly adhering to the latest SSC CGL pattern: General Intelligence & Reasoning (25Q), General Awareness (25Q), Quantitative Aptitude (25Q), and English Comprehension (25Q).',
    exam_name: 'SSC CGL / CHSL',
    exam_code: 'SSC-CGL-T1',
    country_name: 'India',
    mode: 'mock',
    difficulty: 'medium',
    time_limit_minutes: 60,
    passing_score: 65,
    total_marks: 200,
    negative_marks_per_question: 0.5,
    question_count: 100,
    is_ai_generated: false,
    is_featured: true,
    attempt_count: 18950,
    created_at: '2026-01-18T00:00:00Z',
    tags: [
      'SSC CGL',
      'SSC CHSL',
      'Tier 1',
      'Reasoning',
      'Quantitative Aptitude',
      'General Awareness',
    ],
    instructions: [
      'Total duration: 60 minutes.',
      'Sectional distribution: 25 questions per section (Reasoning, GA, Quant, English).',
      'Each correct answer scores +2 marks.',
      'Negative marking penalty: -0.50 marks for each incorrect response.',
    ],
  },
  {
    id: 'test-banking-ibps-po-prelims',
    title: 'IBPS / SBI PO Prelims Speed & Accuracy Benchmark Test',
    description:
      'Section-timed preliminary simulation covering Quantitative Aptitude (Data Interpretation), Reasoning Ability (High-level Puzzles & Seating), and English Language.',
    exam_name: 'IBPS PO / SBI PO (Banking)',
    exam_code: 'BANK-PO-PRE',
    country_name: 'India',
    mode: 'mock',
    difficulty: 'hard',
    time_limit_minutes: 60,
    passing_score: 58,
    total_marks: 100,
    negative_marks_per_question: 0.25,
    question_count: 100,
    is_ai_generated: false,
    is_featured: true,
    attempt_count: 15420,
    created_at: '2026-01-25T00:00:00Z',
    tags: ['Banking', 'IBPS PO', 'SBI PO', 'Reasoning', 'Quant', 'Data Interpretation'],
    instructions: [
      'Total duration: 60 minutes with 20 minutes allocated per section.',
      'Negative marking: 0.25 marks deducted per wrong answer.',
      'Cutoff benchmark target: 60+ for UR category.',
    ],
  },
  {
    id: 'test-rrb-ntpc-cbt1',
    title: 'Railways RRB NTPC Stage-1 CBT Speed Challenge',
    description:
      '100-question Railway Recruitment Board CBT-1 mock: General Awareness (40Q), Mathematics (30Q), and General Intelligence & Reasoning (30Q).',
    exam_name: 'Railways RRB NTPC',
    exam_code: 'RRB-NTPC-CBT1',
    country_name: 'India',
    mode: 'mock',
    difficulty: 'medium',
    time_limit_minutes: 90,
    passing_score: 60,
    total_marks: 100,
    negative_marks_per_question: 0.33,
    question_count: 100,
    is_ai_generated: false,
    is_featured: true,
    attempt_count: 14200,
    created_at: '2026-02-05T00:00:00Z',
    tags: ['Railways', 'RRB NTPC', 'CBT-1', 'General Awareness', 'Maths', 'Reasoning'],
    instructions: [
      'Total duration: 90 minutes.',
      'Negative marking: 1/3rd (0.33 marks) deducted for each incorrect response.',
    ],
  },
  {
    id: 'test-neet-ug-grand-mock',
    title: 'NEET-UG Full Syllabus Diagnostic Grand Mock',
    description:
      'Complete NTA NEET pattern mock with 180 questions: Physics (45Q), Chemistry (45Q), and Biology - Botany & Zoology (90Q).',
    exam_name: 'NEET UG',
    exam_code: 'NEET-UG-FULL',
    country_name: 'India',
    mode: 'mock',
    difficulty: 'hard',
    time_limit_minutes: 200,
    passing_score: 50,
    total_marks: 720,
    negative_marks_per_question: 1.0,
    question_count: 180,
    is_ai_generated: false,
    is_featured: true,
    attempt_count: 22100,
    created_at: '2026-02-12T00:00:00Z',
    tags: ['NEET UG', 'Medical', 'Physics', 'Chemistry', 'Biology', 'NCERT'],
    instructions: [
      'Total duration: 200 minutes (3 hours 20 minutes).',
      'Correct answer: +4 marks.',
      'Incorrect answer: -1 mark negative penalty.',
      'Unanswered: 0 marks.',
    ],
  },
  {
    id: 'test-nda-cds-gat-mock',
    title: 'NDA / CDS General Ability Test (GAT) Mock',
    description:
      'UPSC Defence Examination GAT paper simulation: English (Part A - 50Q) and General Knowledge (Part B - 100Q - Physics, Chemistry, General Science, History, Geography, Current Affairs).',
    exam_name: 'NDA / CDS (Defence)',
    exam_code: 'UPSC-NDA-GAT',
    country_name: 'India',
    mode: 'mock',
    difficulty: 'medium',
    time_limit_minutes: 150,
    passing_score: 40,
    total_marks: 600,
    negative_marks_per_question: 1.33,
    question_count: 150,
    is_ai_generated: false,
    is_featured: true,
    attempt_count: 8750,
    created_at: '2026-02-18T00:00:00Z',
    tags: ['NDA', 'CDS', 'Defence', 'UPSC', 'General Ability', 'English', 'GK'],
  },
  {
    id: 'test-cuet-ug-general-test',
    title: 'CUET UG Section-III General Test Practice Mock',
    description:
      'NTA CUET UG Section 3 pattern: General Knowledge, Current Affairs, General Mental Ability, Numerical Ability, and Quantitative Reasoning.',
    exam_name: 'CUET UG',
    exam_code: 'CUET-UG-SEC3',
    country_name: 'India',
    mode: 'practice',
    difficulty: 'easy',
    time_limit_minutes: 60,
    passing_score: 50,
    total_marks: 250,
    negative_marks_per_question: 1.0,
    question_count: 60,
    is_ai_generated: false,
    is_featured: true,
    attempt_count: 9800,
    created_at: '2026-02-22T00:00:00Z',
    tags: ['CUET UG', 'Central Universities', 'General Test', 'Numerical Ability'],
  },
  {
    id: 'test-cat-dilr-qa',
    title: 'CAT Quantitative Aptitude & Data Interpretation Sectional Mock',
    description:
      'IIM CAT pattern sectional test featuring Caselets, Tables, Graphs, and Advanced Arithmetic, Algebra & Modern Math.',
    exam_name: 'CAT / MBA',
    exam_code: 'IIM-CAT-SEC',
    country_name: 'India',
    mode: 'mock',
    difficulty: 'hard',
    time_limit_minutes: 80,
    passing_score: 50,
    total_marks: 120,
    negative_marks_per_question: 1.0,
    question_count: 40,
    is_ai_generated: false,
    is_featured: true,
    attempt_count: 11200,
    created_at: '2026-02-26T00:00:00Z',
    tags: ['CAT', 'MBA', 'DILR', 'Quantitative Aptitude', 'Data Interpretation'],
  },
  {
    id: 'test-dsa-assessment',
    title: 'Data Structures & Algorithmic Complexity Benchmark',
    description:
      'Comprehensive test covering Big-O notation, trees, graphs, heaps, dynamic programming, and amortized runtime.',
    exam_name: 'Software Engineering Core',
    exam_code: 'SWE-DSA-101',
    country_name: 'Global',
    mode: 'timed_challenge',
    difficulty: 'medium',
    time_limit_minutes: 45,
    passing_score: 70,
    total_marks: 100,
    negative_marks_per_question: 0.25,
    question_count: 25,
    is_ai_generated: false,
    is_featured: true,
    attempt_count: 3420,
    created_at: '2026-01-15T00:00:00Z',
  },
  {
    id: 'test-sys-design-eval',
    title: 'Distributed System Design & Microservices Evaluation',
    description:
      'Scenario-based evaluation on caching strategies, load balancing, Kafka event pipelines, and database replication.',
    exam_name: 'Systems Architecture',
    exam_code: 'SWE-SYS-201',
    country_name: 'Global',
    mode: 'mock',
    difficulty: 'hard',
    time_limit_minutes: 60,
    passing_score: 75,
    total_marks: 100,
    negative_marks_per_question: 0,
    question_count: 20,
    is_ai_generated: true,
    is_featured: true,
    attempt_count: 1890,
    created_at: '2026-02-01T00:00:00Z',
  },
  {
    id: 'test-react-ts-eval',
    title: 'Modern TypeScript & Frontend Engineering Assessment',
    description:
      'Evaluate your mastery of TypeScript generics, React concurrent features, state management, and Web Vitals.',
    exam_name: 'Frontend Specialization',
    exam_code: 'SWE-FE-301',
    country_name: 'Global',
    mode: 'practice',
    difficulty: 'medium',
    time_limit_minutes: 30,
    passing_score: 65,
    total_marks: 50,
    negative_marks_per_question: 0,
    question_count: 15,
    is_ai_generated: false,
    is_featured: true,
    attempt_count: 5120,
    created_at: '2026-02-20T00:00:00Z',
  },
]

// Service
export const testsAService = {
  // Retrieve Official PYQ Papers and Historical Shift Benchmarks
  getPyqCatalog: (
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
  ) => {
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

    return fetchApi(`/tests/pyq/catalog${queryStr}`, signal ? { signal } : {})
      .then(res => {
        const rawPapers = res.data?.papers ?? (Array.isArray(res.data) ? res.data : [])
        const benchmarks =
          res.data?.benchmarks ??
          Object.entries(OFFICIAL_HISTORICAL_BENCHMARKS).map(([key, val]) => ({ key, ...val }))
        const normalized =
          rawPapers.length > 0
            ? rawPapers.map(normalizeTest)
            : OFFICIAL_PYQ_PAPERS.map(p => normalizeTest(p as any))
        return {
          status: 'success',
          data: {
            papers: normalized,
            benchmarks,
            meta: res.data?.meta,
          },
        }
      })
      .catch(() => {
        return {
          status: 'success',
          data: {
            papers: OFFICIAL_PYQ_PAPERS.map(p => normalizeTest(p as any)),
            benchmarks: Object.entries(OFFICIAL_HISTORICAL_BENCHMARKS).map(([key, val]) => ({
              key,
              ...val,
            })),
          },
        }
      }) as Promise<{
      status: string
      data: {
        papers: TestA[]
        benchmarks: any[]
        meta?: { total: number; page: number; limit: number; pages: number }
      }
    }>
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
      body: JSON.stringify({ questionId, currentLevel, hintLevel: currentLevel + 1 }),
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
  getPyqPercentilePrediction: (rawScore: number, benchmarkKey: string) => {
    return fetchApi('/tests/pyq/predict-percentile', {
      method: 'POST',
      body: JSON.stringify({ rawScore, benchmarkKey }),
    })
      .then(res => ({
        status: res.status ?? 'success',
        data: (res.data ??
          calculateShiftPercentileLocally(rawScore, benchmarkKey)) as PercentilePredictionResult,
      }))
      .catch(() => ({
        status: 'success',
        data: calculateShiftPercentileLocally(rawScore, benchmarkKey),
      })) as Promise<{ status: string; data: PercentilePredictionResult }>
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
    isTechTrack?: boolean
    trackMode?: string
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

    const filterByExamOrFallback = (testsList: TestA[]) => {
      let filtered = testsList
      const examTarget = (filters?.exam || filters?.examId || '').toLowerCase()
      if (examTarget) {
        filtered = filtered.filter(
          t =>
            (t.exam_name || '').toLowerCase().includes(examTarget) ||
            (t.exam_code || '').toLowerCase().includes(examTarget) ||
            (t.tags || []).some((tag: string) => tag.toLowerCase().includes(examTarget))
        )
      }
      if (filters?.isTechTrack === false || filters?.trackMode === 'EXAM_PREP') {
        filtered = filtered.filter(t => {
          const isTech =
            (t.exam_name || '').toLowerCase().includes('software') ||
            (t.exam_name || '').toLowerCase().includes('frontend') ||
            (t.exam_name || '').toLowerCase().includes('systems architecture') ||
            (t.exam_code || '').toLowerCase().startsWith('swe-')
          return !isTech
        })
      }
      return filtered
    }

    const request = filters?.signal ? fetchApi(url, { signal: filters.signal }) : fetchApi(url)
    return request
      .then(res => {
        const records = Array.isArray(res.data) ? res.data : res.data?.results
        if (!Array.isArray(records)) throw new Error('Invalid test catalog response')
        const mapped = records.length > 0 ? (records.map(normalizeTest) as TestA[]) : FALLBACK_TESTS
        return {
          status: res.status ?? 'success',
          data: filterByExamOrFallback(mapped),
          ...(res.meta
            ? { hasNext: res.meta.hasNext === true, total: Number(res.meta.total) }
            : {}),
        }
      })
      .catch(() => {
        return {
          status: 'success',
          data: filterByExamOrFallback(FALLBACK_TESTS),
        }
      }) as Promise<{ status: string; data: TestA[]; hasNext?: boolean; total?: number }>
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
        isPYQ?: boolean
        pyqYear?: number
        pyqShift?: string
        pyqPaperName?: string
        markingScheme?: any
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
  getAttempts: (limit?: number, examSlug?: string) => {
    const params = new URLSearchParams()
    if (limit) params.set('limit', String(limit))
    if (examSlug) params.set('exam', examSlug)
    const qs = params.toString()
    return fetchApi(`/tests/attempts${qs ? `?${qs}` : ''}`).then(res => {
      const data = res.data ?? res
      const results = data?.results ?? data?.data ?? []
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
    fetchApi(`/tests/attempts/${attemptId}`).then(res => ({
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

  // Authoritative server-side remaining time for active test attempt
  getExamTimeRemaining: (testId: string) =>
    fetchApi(`/tests/${testId}/time`).then(res => ({
      status: res.status ?? 'success',
      data: res.data as { isValid: boolean; remainingSeconds: number; timeLimitSeconds: number },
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
