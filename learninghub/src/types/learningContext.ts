/**
 * Canonical Types for LearningHub Active Learning Context.
 * Single source of truth across Header, Dashboard, Catalog, Tests A+, and Search.
 */

export type ExamDifficulty = 'EASY' | 'MEDIUM' | 'HARD' | 'MIXED' | 'ADAPTIVE'
export type PreparationStage = 'FOUNDATION' | 'INTERMEDIATE' | 'INTENSIVE_REVISION' | 'MOCK_DRILL'
export type TrackMode = 'EXAM_PREP' | 'TECH_CAREER' | 'ALL'

export interface ActiveCountryInfo {
  id: string
  name: string
  code: string
  flagEmoji?: string | null
}

export interface ActiveTopicInfo {
  id: string
  name: string
  slug: string
  order?: number
}

export interface ActiveSubjectInfo {
  id: string
  name: string
  slug: string
  icon?: string | null
  topics?: ActiveTopicInfo[]
}

export interface ActiveExamInfo {
  id: string
  name: string
  slug: string
  description?: string | null
  countryId?: string
  authority?: string | null
  targetExamDate?: string | null
  country?: ActiveCountryInfo | null
  subjects?: ActiveSubjectInfo[]
  category?: string
  pattern?: Record<string, unknown> | null
  standardDuration?: number
  negativeMarking?: boolean
  markingScheme?: string
  totalQuestions?: number
  passingCutoff?: number
  blueprint?: Record<string, unknown> | null
  [key: string]: any
}

export interface ExamCategoryGroup {
  id: string
  name: string
  icon?: string
  description?: string
  examSlugs: string[]
}

export interface StudentPreferenceUpdate {
  countryId?: string | null
  stateRegion?: string | null
  examId?: string | null
  examAuthority?: string | null
  targetExamDate?: string | null
  preparationStage?: PreparationStage | null
  preferredLanguage?: string
  studyHoursPerDay?: number
  difficulty?: ExamDifficulty
  dailyGoal?: number
  subjectIds?: string[]
  trackMode?: TrackMode
}

export interface LearningContextState {
  // Primary identifiers
  countryId: string | null
  stateRegion: string | null
  examId: string | null
  examAuthority: string | null
  targetExamDate: string | null
  preparationStage: PreparationStage | null
  preferredLanguage: string
  studyHoursPerDay: number
  subjectIds: string[]
  difficulty: ExamDifficulty
  dailyGoal: number
  trackMode: TrackMode

  // Hydrated metadata for zero-latency UI rendering
  activeCountry: ActiveCountryInfo | null
  activeExam: ActiveExamInfo | null
  activeSubjects: ActiveSubjectInfo[]
  targetExams: ActiveExamInfo[]

  // Status flags
  isConfigured: boolean
  isLoading: boolean
  lastUpdated: string | null

  // Helpers
  isTechTrack: () => boolean

  // Actions
  setTrackMode: (mode: TrackMode) => Promise<void>
  setContext: (context: Partial<LearningContextState>, persistServer?: boolean) => Promise<void>
  switchExam: (exam: ActiveExamInfo, defaultSubjects?: ActiveSubjectInfo[]) => Promise<void>
  setSubjects: (subjectIds: string[]) => Promise<void>
  toggleSubject: (subjectId: string) => Promise<void>
  setDifficulty: (difficulty: ExamDifficulty) => Promise<void>
  setDailyGoal: (dailyGoal: number) => Promise<void>
  setStudentPreferences: (prefs: Partial<StudentPreferenceUpdate>) => Promise<void>
  addTargetExam: (exam: ActiveExamInfo) => Promise<void>
  removeTargetExam: (examId: string) => Promise<void>
  clearContext: () => void
  reconcileWithUser: (userPreference: UserPreferencePayload | null | undefined) => void
}

export interface UserPreferencePayload {
  id?: string
  userId?: string
  countryId?: string | null
  examId?: string | null
  subjectIds?: string[]
  difficulty?: ExamDifficulty
  dailyGoal?: number
  trackMode?: TrackMode
  country?: ActiveCountryInfo | null
  exam?:
    | ActiveExamInfo
    | { id: string; name: string; slug: string; description?: string | null; countryId?: string }
    | null
  subjects?: ActiveSubjectInfo[] | Array<{ id: string; name: string; slug: string }>
}

export interface ContentFilterContext {
  examId?: string | null
  subjectIds?: string[]
  countryId?: string | null
  difficulty?: ExamDifficulty | string
  includeGeneral?: boolean
  search?: string
  page?: number
  limit?: number
}
