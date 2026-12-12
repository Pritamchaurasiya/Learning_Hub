-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "ExperimentStatus" AS ENUM ('draft', 'running', 'paused', 'completed', 'archived');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('STUDENT', 'INSTRUCTOR', 'ADMIN', 'SUPERADMIN');

-- CreateEnum
CREATE TYPE "DifficultyLevel" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT');

-- CreateEnum
CREATE TYPE "AttemptStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'ABANDONED', 'TIMEOUT');

-- CreateEnum
CREATE TYPE "ActivityType" AS ENUM ('LOGIN', 'LOGOUT', 'REGISTER', 'PASSWORD_CHANGE', 'EMAIL_VERIFIED', 'QUIZ_START', 'QUIZ_COMPLETE', 'QUIZ_ABANDON', 'PROFILE_UPDATE', 'SETTINGS_UPDATE', 'ACHIEVEMENT_UNLOCK', 'STREAK_MILESTONE');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'SOFT_DELETE', 'RESTORE', 'LOGIN', 'LOGOUT', 'PASSWORD_CHANGE', 'EMAIL_CHANGE', 'ROLE_CHANGE', 'PERMISSION_CHANGE', 'EXPORT', 'IMPORT', 'SETTINGS_CHANGE');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('INFO', 'WARNING', 'ERROR', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ExamType" AS ENUM ('UPSC', 'JEE_MAIN', 'JEE_ADVANCED', 'NEET', 'CAT', 'GATE', 'SSC_CGL', 'BANK_PO', 'A_LEVEL', 'GCSE', 'SAT');

-- CreateEnum
CREATE TYPE "TestMode" AS ENUM ('PRACTICE', 'MOCK', 'TIMED_CHALLENGE', 'ADAPTIVE', 'FLASHCARD', 'CONTEST', 'PYQ');

-- CreateEnum
CREATE TYPE "TestDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD', 'MIXED', 'ADAPTIVE');

-- CreateEnum
CREATE TYPE "QuestionType" AS ENUM ('MCQ', 'MSQ', 'NUMERICAL', 'CODING', 'SUBJECTIVE');

-- CreateEnum
CREATE TYPE "QuestionStatus" AS ENUM ('DRAFT', 'REVIEW', 'PUBLISHED', 'ARCHIVED', 'RETIRED');

-- CreateEnum
CREATE TYPE "QuestionProvenance" AS ENUM ('MANUAL', 'AI', 'IMPORTED', 'PYQ');

-- CreateEnum
CREATE TYPE "BloomLevel" AS ENUM ('REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE');

-- CreateEnum
CREATE TYPE "ConceptType" AS ENUM ('TOPIC', 'SUBTOPIC', 'SKILL', 'PREREQUISITE');

-- CreateEnum
CREATE TYPE "RecommendationType" AS ENUM ('NEXT_TOPIC', 'NEXT_TEST', 'PRACTICE_SET', 'REVISION_PLAN', 'IMPROVEMENT_PLAN', 'ROADMAP', 'SPACED_REPETITION', 'RETENTION_NUDGE', 'SUBSCRIPTION_UPGRADE', 'AI_TUTOR_PROMPT');

-- CreateEnum
CREATE TYPE "AIProviderStatus" AS ENUM ('ACTIVE', 'DEPRECATED', 'RATE_LIMITED', 'ERROR');

-- CreateEnum
CREATE TYPE "AIProviderName" AS ENUM ('OPENAI', 'ANTHROPIC', 'GOOGLE', 'AZURE', 'LOCAL', 'CUSTOM');

-- CreateEnum
CREATE TYPE "ChatRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('INFO', 'SUCCESS', 'WARNING', 'ERROR', 'ACHIEVEMENT', 'REMINDER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "ProgrammingLanguage" AS ENUM ('JAVASCRIPT', 'TYPESCRIPT', 'PYTHON', 'JAVA', 'CPP', 'GO', 'RUST');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('PENDING', 'ACCEPTED', 'WRONG_ANSWER', 'TIME_LIMIT_EXCEEDED', 'RUNTIME_ERROR', 'COMPILATION_ERROR', 'REJECTED');

-- CreateEnum
CREATE TYPE "AreaSnapshotType" AS ENUM ('WEAK', 'STRONG');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING_PAYMENT', 'PAID', 'FAILED', 'REFUNDED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PaymentGateway" AS ENUM ('RAZORPAY', 'STRIPE', 'MANUAL');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENTAGE', 'FIXED');

-- CreateEnum
CREATE TYPE "SubscriptionStatusEnum" AS ENUM ('ACTIVE', 'CANCELED', 'PAST_DUE', 'TRIALING', 'UNPAID', 'EXPIRED');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "username" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'STUDENT',
    "xp" INTEGER NOT NULL DEFAULT 0,
    "level" INTEGER NOT NULL DEFAULT 1,
    "streak" INTEGER NOT NULL DEFAULT 0,
    "longestStreak" INTEGER NOT NULL DEFAULT 0,
    "lastActive" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastLoginAt" TIMESTAMP(3),
    "loginCount" INTEGER NOT NULL DEFAULT 0,
    "failedLogins" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "emailVerifiedAt" TIMESTAMP(3),
    "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
    "mfaSecret" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "avatar" TEXT,
    "bio" TEXT,
    "location" TEXT,
    "website" TEXT,
    "dateOfBirth" TIMESTAMP(3),
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "preferredLanguage" TEXT NOT NULL DEFAULT 'en',
    "countryId" TEXT,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_achievements" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "achievementId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "icon" TEXT,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_achievements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tests" (
    "id" TEXT NOT NULL,
    "examId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "timeLimit" INTEGER NOT NULL DEFAULT 15,
    "passingScore" INTEGER NOT NULL DEFAULT 60,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "mode" "TestMode" NOT NULL DEFAULT 'MOCK',
    "difficulty" "TestDifficulty" NOT NULL DEFAULT 'MIXED',
    "totalMarks" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "negativeMarks" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "isAiGenerated" BOOLEAN NOT NULL DEFAULT false,
    "isPYQ" BOOLEAN NOT NULL DEFAULT false,
    "pyqYear" INTEGER,
    "pyqShift" TEXT,
    "pyqPaperName" TEXT,
    "markingScheme" JSONB,
    "shuffleQuestions" BOOLEAN NOT NULL DEFAULT false,
    "shuffleOptions" BOOLEAN NOT NULL DEFAULT false,
    "templateId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "search_vector" tsvector,

    CONSTRAINT "tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "topicId" TEXT,
    "text" TEXT NOT NULL,
    "type" "QuestionType" NOT NULL DEFAULT 'MCQ',
    "difficulty" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "bloomLevel" "BloomLevel" NOT NULL DEFAULT 'UNDERSTAND',
    "explanation" TEXT,
    "solutionSteps" JSONB,
    "tags" TEXT[],
    "imageUrl" TEXT,
    "isAiGenerated" BOOLEAN NOT NULL DEFAULT false,
    "points" INTEGER NOT NULL DEFAULT 10,
    "order" INTEGER NOT NULL,
    "sectionId" TEXT,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "options" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL DEFAULT false,
    "explanation" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_sections" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "order" INTEGER NOT NULL DEFAULT 1,
    "durationMinutes" INTEGER,
    "isTimed" BOOLEAN NOT NULL DEFAULT false,
    "cutOffMarks" DOUBLE PRECISION,
    "maxQuestionsToAttempt" INTEGER,
    "sectionType" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_results" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "score" INTEGER NOT NULL,
    "cbmScore" INTEGER NOT NULL DEFAULT 0,
    "totalPoints" INTEGER NOT NULL,
    "percentage" DOUBLE PRECISION NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "timeTaken" INTEGER NOT NULL,
    "status" "AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "completedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_attempt_answers" (
    "id" TEXT NOT NULL,
    "testResultId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "selectedOptions" TEXT[],
    "textAnswer" TEXT,
    "confidence" TEXT,
    "timeSpent" INTEGER NOT NULL DEFAULT 0,
    "isCorrect" BOOLEAN,
    "marksObtained" INTEGER,
    "aiFeedback" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_attempt_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "problems" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "difficulty" "DifficultyLevel" NOT NULL DEFAULT 'INTERMEDIATE',
    "category" TEXT NOT NULL,
    "tags" TEXT[],
    "points" INTEGER NOT NULL DEFAULT 100,
    "starterCode" TEXT,
    "testCases" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "search_vector" tsvector,

    CONSTRAINT "problems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "problem_submissions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "language" "ProgrammingLanguage" NOT NULL DEFAULT 'JAVASCRIPT',
    "status" "SubmissionStatus" NOT NULL DEFAULT 'PENDING',
    "score" INTEGER NOT NULL DEFAULT 0,
    "executionTime" INTEGER,
    "memoryUsed" INTEGER,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "problem_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL DEFAULT 'INFO',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "actionUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_goals" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "targetMinutes" INTEGER NOT NULL DEFAULT 30,
    "completedMinutes" INTEGER NOT NULL DEFAULT 0,
    "completed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "daily_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_logs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "activityType" "ActivityType" NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "sessionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedBy" TEXT,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "deviceId" TEXT,
    "deviceName" TEXT,
    "deviceType" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "location" TEXT,
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "action" "AuditAction" NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "oldValues" JSONB,
    "newValues" JSONB,
    "description" TEXT,
    "severity" "Severity" NOT NULL DEFAULT 'INFO',
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "sessionId" TEXT,
    "requestId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pyqs" (
    "id" TEXT NOT NULL,
    "examType" "ExamType" NOT NULL,
    "examId" TEXT,
    "subjectName" TEXT,
    "subjectId" TEXT,
    "year" INTEGER NOT NULL,
    "paper" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "options" TEXT[],
    "answer" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "marks" INTEGER NOT NULL DEFAULT 1,
    "negativeMarks" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tags" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pyqs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formulas" (
    "id" TEXT NOT NULL,
    "examType" "ExamType" NOT NULL,
    "subjectId" TEXT,
    "topic" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "formula" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "variables" JSONB,
    "examples" TEXT[],
    "tags" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "formulas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revision_notes" (
    "id" TEXT NOT NULL,
    "examType" "ExamType" NOT NULL,
    "subjectId" TEXT,
    "topic" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "keyPoints" TEXT[],
    "tags" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "revision_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "countries" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "flagEmoji" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "countries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exams" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "pattern" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "search_vector" tsvector,

    CONSTRAINT "exams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subjects" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "icon" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "subjects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topics" (
    "id" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "examId" TEXT,
    "subjectId" TEXT,
    "topicIds" TEXT[],
    "difficulty" "TestDifficulty" NOT NULL DEFAULT 'MIXED',
    "mode" "TestMode" NOT NULL DEFAULT 'PRACTICE',
    "questionCount" INTEGER NOT NULL DEFAULT 10,
    "timeLimit" INTEGER NOT NULL DEFAULT 15,
    "promptTemplate" TEXT NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_exam_preferences" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "countryId" TEXT,
    "examId" TEXT,
    "subjectIds" TEXT[],
    "difficulty" "TestDifficulty" NOT NULL DEFAULT 'MEDIUM',
    "dailyGoal" INTEGER NOT NULL DEFAULT 10,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_exam_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_chat_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_chat_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_chat_messages" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "role" "ChatRole" NOT NULL DEFAULT 'USER',
    "content" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_bookmarks" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_bookmarks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topic_performances" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "topicName" TEXT,
    "subjectName" TEXT,
    "totalAttempts" INTEGER NOT NULL DEFAULT 0,
    "correctAnswers" INTEGER NOT NULL DEFAULT 0,
    "accuracy" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "avgTimeSeconds" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMP(3),
    "strengthLevel" TEXT NOT NULL DEFAULT 'unknown',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "topic_performances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiments" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "ExperimentStatus" NOT NULL DEFAULT 'draft',
    "trafficAllocation" INTEGER NOT NULL DEFAULT 100,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "experiments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiment_variants" (
    "id" TEXT NOT NULL,
    "experimentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "trafficWeight" INTEGER NOT NULL,
    "config" JSONB NOT NULL,
    "isControl" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "experiment_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiment_assignments" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "experimentId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "experiment_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiment_events" (
    "id" TEXT NOT NULL,
    "experimentId" TEXT NOT NULL,
    "variant" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "experiment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_banks" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "examId" TEXT,
    "subjectId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "question_banks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "canonical_questions" (
    "id" TEXT NOT NULL,
    "bankId" TEXT NOT NULL,
    "type" "QuestionType" NOT NULL DEFAULT 'MCQ',
    "status" "QuestionStatus" NOT NULL DEFAULT 'DRAFT',
    "provenance" "QuestionProvenance" NOT NULL DEFAULT 'MANUAL',
    "difficulty" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "bloomLevel" "BloomLevel" NOT NULL DEFAULT 'UNDERSTAND',
    "language" TEXT NOT NULL DEFAULT 'en',
    "stem" TEXT NOT NULL,
    "prompt" TEXT,
    "explanation" TEXT,
    "solutionSteps" JSONB,
    "tags" TEXT[],
    "isAiGenerated" BOOLEAN NOT NULL DEFAULT false,
    "qualityScore" DOUBLE PRECISION,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "canonical_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_versions" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "stem" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "explanation" TEXT,
    "solutionSteps" JSONB,
    "difficulty" DOUBLE PRECISION NOT NULL,
    "bloomLevel" "BloomLevel" NOT NULL,
    "qualityScore" DOUBLE PRECISION,
    "similarityHash" TEXT,
    "changeReason" TEXT,
    "changedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_options" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL DEFAULT false,
    "explanation" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "question_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "concepts" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "type" "ConceptType" NOT NULL DEFAULT 'TOPIC',
    "order" INTEGER NOT NULL DEFAULT 0,
    "subjectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "concepts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "concept_prerequisites" (
    "id" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "prerequisiteId" TEXT NOT NULL,
    "strength" TEXT NOT NULL DEFAULT 'required',

    CONSTRAINT "concept_prerequisites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_concepts" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1.0,

    CONSTRAINT "question_concepts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_topics" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1.0,

    CONSTRAINT "question_topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_assets" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "assetType" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "altText" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "question_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_similarity_hashes" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "model" TEXT NOT NULL,

    CONSTRAINT "question_similarity_hashes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_quality_metrics" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "discrimination" DOUBLE PRECISION,
    "guessFactor" DOUBLE PRECISION,
    "slippingFactor" DOUBLE PRECISION,
    "exposureCount" INTEGER NOT NULL DEFAULT 0,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "incorrectCount" INTEGER NOT NULL DEFAULT 0,
    "lastCalculated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_quality_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_reviews" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "reviewerId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "comment" TEXT,
    "rating" INTEGER,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_flags" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "userId" TEXT,
    "reason" TEXT NOT NULL,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_blueprints" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "totalMarks" DOUBLE PRECISION NOT NULL,
    "totalQuestions" INTEGER NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "sections" JSONB NOT NULL,
    "topicWeights" JSONB NOT NULL,
    "difficultyWeights" JSONB NOT NULL,
    "bloomWeights" JSONB NOT NULL,
    "negativeMarks" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "passingScore" DOUBLE PRECISION NOT NULL DEFAULT 60,
    "randomizationSeedPolicy" TEXT NOT NULL DEFAULT 'RANDOM',
    "version" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_blueprints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_blueprint_sections" (
    "id" TEXT NOT NULL,
    "blueprintId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "marks" DOUBLE PRECISION NOT NULL,
    "questionCount" INTEGER NOT NULL,
    "timeMinutes" INTEGER,
    "topicWeights" JSONB NOT NULL,
    "difficultyWeights" JSONB NOT NULL,

    CONSTRAINT "test_blueprint_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_blueprint_topic_rules" (
    "id" TEXT NOT NULL,
    "blueprintId" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "questionCount" INTEGER NOT NULL,
    "marks" DOUBLE PRECISION NOT NULL,
    "difficulty" TEXT,
    "questionTypes" JSONB,

    CONSTRAINT "test_blueprint_topic_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_scoring_policies" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "negativeMarking" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "partialCredit" BOOLEAN NOT NULL DEFAULT false,
    "roundingRule" TEXT NOT NULL DEFAULT 'NEAREST',
    "timePenalty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "minPassingScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "maxScore" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exam_scoring_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "blueprintId" TEXT,
    "status" "AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_session_items" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "test_session_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_attempts" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "blueprintId" TEXT,
    "score" DOUBLE PRECISION NOT NULL,
    "totalPoints" DOUBLE PRECISION NOT NULL,
    "percentage" DOUBLE PRECISION NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "timeTaken" INTEGER NOT NULL,
    "status" "AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_attempts" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "timeSpent" INTEGER NOT NULL DEFAULT 0,
    "isFlagged" BOOLEAN NOT NULL DEFAULT false,
    "attemptOrder" INTEGER NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_responses" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "examId" TEXT,
    "subjectId" TEXT,
    "topicId" TEXT,
    "selectedOptionId" TEXT,
    "selectedOptions" TEXT[],
    "isCorrect" BOOLEAN NOT NULL,
    "marksObtained" DOUBLE PRECISION NOT NULL,
    "rawAnswer" TEXT,
    "timeSpentSeconds" INTEGER NOT NULL DEFAULT 0,
    "confidence" TEXT,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attempt_snapshots" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "snapshotData" JSONB NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attempt_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_attempt_events" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT,
    "sessionId" TEXT,
    "userId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "test_attempt_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_topic_mastery" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "topicName" TEXT NOT NULL,
    "subjectId" TEXT,
    "subjectName" TEXT,
    "masteryScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "accuracy" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalAttempts" INTEGER NOT NULL DEFAULT 0,
    "correctAnswers" INTEGER NOT NULL DEFAULT 0,
    "avgTimeSeconds" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "consistencyScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "recencyScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "difficultyAdjustedAccuracy" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "strengthLevel" TEXT NOT NULL DEFAULT 'unknown',
    "lastAttemptAt" TIMESTAMP(3),
    "predictedScore" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_topic_mastery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_concept_mastery" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "conceptName" TEXT NOT NULL,
    "masteryScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalAttempts" INTEGER NOT NULL DEFAULT 0,
    "correctAnswers" INTEGER NOT NULL DEFAULT 0,
    "prerequisiteScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_concept_mastery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_exam_mastery" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "examName" TEXT NOT NULL,
    "masteryScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalTests" INTEGER NOT NULL DEFAULT 0,
    "avgScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "predictedPercentile" DOUBLE PRECISION,
    "targetScore" DOUBLE PRECISION,
    "readinessScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastTestAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_exam_mastery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_daily_stats" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "questionsAnswered" INTEGER NOT NULL DEFAULT 0,
    "correctAnswers" INTEGER NOT NULL DEFAULT 0,
    "testsCompleted" INTEGER NOT NULL DEFAULT 0,
    "studyTimeMinutes" INTEGER NOT NULL DEFAULT 0,
    "xpEarned" INTEGER NOT NULL DEFAULT 0,
    "avgAccuracy" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "topicsPracticed" INTEGER NOT NULL DEFAULT 0,
    "streakDay" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_daily_stats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_performance_snapshots" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "snapshotDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "overallAccuracy" DOUBLE PRECISION NOT NULL,
    "totalTests" INTEGER NOT NULL,
    "totalQuestions" INTEGER NOT NULL,
    "masteryByTopic" JSONB NOT NULL,
    "masteryByConcept" JSONB NOT NULL,
    "weaknessSnapshot" JSONB NOT NULL,
    "strengthSnapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_performance_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "score_predictions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "predictedScore" DOUBLE PRECISION NOT NULL,
    "confidenceLow" DOUBLE PRECISION NOT NULL,
    "confidenceHigh" DOUBLE PRECISION NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "modelVersion" TEXT,
    "factors" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "score_predictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rank_predictions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "predictedRank" INTEGER,
    "predictedPercentile" DOUBLE PRECISION,
    "confidenceLow" DOUBLE PRECISION,
    "confidenceHigh" DOUBLE PRECISION,
    "confidence" DOUBLE PRECISION NOT NULL,
    "modelVersion" TEXT,
    "factors" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rank_predictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "percentile_tables" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "percentile" DOUBLE PRECISION NOT NULL,
    "rank" INTEGER,
    "sampleSize" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "percentile_tables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_velocity_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "topicId" TEXT,
    "conceptId" TEXT,
    "velocity" DOUBLE PRECISION NOT NULL,
    "acceleration" DOUBLE PRECISION NOT NULL,
    "previousScore" DOUBLE PRECISION,
    "currentScore" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learning_velocity_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_area_snapshots" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "AreaSnapshotType" NOT NULL,
    "snapshot" JSONB NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_area_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendation_requests" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "RecommendationType" NOT NULL,
    "context" JSONB NOT NULL,
    "resultCount" INTEGER NOT NULL DEFAULT 5,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recommendation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendation_results" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "RecommendationType" NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "priorityScore" DOUBLE PRECISION NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "expectedImpact" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "expiry" TIMESTAMP(3),
    "consumed" BOOLEAN NOT NULL DEFAULT false,
    "feedback" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recommendation_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_plans" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "targetExamId" TEXT,
    "targetScore" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "learning_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_plan_items" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "dueDate" TIMESTAMP(3),
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learning_plan_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spaced_repetition_schedules" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "topicId" TEXT,
    "conceptId" TEXT,
    "intervalDays" INTEGER NOT NULL DEFAULT 1,
    "easeFactor" DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    "repetitions" INTEGER NOT NULL DEFAULT 0,
    "lastReview" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextReview" TIMESTAMP(3) NOT NULL,
    "lapses" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "spaced_repetition_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_goals" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "targetValue" DOUBLE PRECISION NOT NULL,
    "currentValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "deadline" TIMESTAMP(3),
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendation_feedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "recommendationId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "outcome" TEXT,
    "scoreChange" DOUBLE PRECISION,
    "timeToComplete" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recommendation_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_providers" (
    "id" TEXT NOT NULL,
    "name" "AIProviderName" NOT NULL,
    "displayName" TEXT NOT NULL,
    "apiKey" TEXT,
    "baseUrl" TEXT,
    "status" "AIProviderStatus" NOT NULL DEFAULT 'ACTIVE',
    "config" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_models" (
    "id" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "capabilities" JSONB NOT NULL,
    "costPer1kTokens" DOUBLE PRECISION,
    "maxTokens" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prompt_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "template" TEXT NOT NULL,
    "variables" TEXT[],
    "modelType" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prompt_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_generation_requests" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "providerId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "promptTemplateId" TEXT,
    "input" JSONB NOT NULL,
    "output" JSONB,
    "validationResult" JSONB,
    "guardrailResult" JSONB,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "latencyMs" INTEGER,
    "tokensUsed" INTEGER,
    "cost" DOUBLE PRECISION,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ai_generation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_generation_outputs" (
    "id" TEXT NOT NULL,
    "generationRequestId" TEXT NOT NULL,
    "outputType" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_generation_outputs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_generation_validations" (
    "id" TEXT NOT NULL,
    "generationRequestId" TEXT NOT NULL,
    "validatorType" TEXT NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_generation_validations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_guardrail_decisions" (
    "id" TEXT NOT NULL,
    "generationRequestId" TEXT NOT NULL,
    "decisionType" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_guardrail_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_cost_logs" (
    "id" TEXT NOT NULL,
    "generationRequestId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "userId" TEXT,
    "tokensInput" INTEGER NOT NULL DEFAULT 0,
    "tokensOutput" INTEGER NOT NULL DEFAULT 0,
    "cost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_cost_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_eval_results" (
    "id" TEXT NOT NULL,
    "evalSetId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "latencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_eval_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ebooks" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL DEFAULT 'Intermediate',
    "description" TEXT NOT NULL,
    "coverUrl" TEXT,
    "totalChapters" INTEGER NOT NULL DEFAULT 1,
    "estimatedReadingTimeMins" INTEGER NOT NULL DEFAULT 60,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 4.9,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ebooks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ebook_chapters" (
    "id" TEXT NOT NULL,
    "ebookId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 1,
    "contentMarkdown" TEXT NOT NULL,
    "estimatedReadTimeMins" INTEGER NOT NULL DEFAULT 15,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ebook_chapters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ebook_highlights" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ebookId" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'yellow',
    "startOffset" INTEGER NOT NULL DEFAULT 0,
    "endOffset" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ebook_highlights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ebook_reading_progress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ebookId" TEXT NOT NULL,
    "lastChapterId" TEXT NOT NULL,
    "percentComplete" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ebook_reading_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "couponCode" TEXT,
    "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart_items" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "courseTitle" TEXT NOT NULL,
    "courseThumbnail" TEXT,
    "instructorName" TEXT,
    "price" DOUBLE PRECISION NOT NULL,
    "originalPrice" DOUBLE PRECISION,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "paymentGateway" "PaymentGateway" NOT NULL DEFAULT 'RAZORPAY',
    "gatewayOrderId" TEXT,
    "gatewayPaymentId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "couponCode" TEXT,
    "discountAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "paidAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "courseTitle" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupons" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENTAGE',
    "discountValue" DOUBLE PRECISION NOT NULL,
    "maxUses" INTEGER,
    "currentUses" INTEGER NOT NULL DEFAULT 0,
    "minOrderAmount" DOUBLE PRECISION,
    "maxDiscountAmount" DOUBLE PRECISION,
    "expiresAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupon_usages" (
    "id" TEXT NOT NULL,
    "couponId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orderId" TEXT,
    "usedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupon_usages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_tiers" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" DOUBLE PRECISION NOT NULL,
    "interval" TEXT NOT NULL DEFAULT 'month',
    "features" JSONB NOT NULL,
    "stripePriceId" TEXT,
    "isPopular" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscription_tiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tierId" TEXT NOT NULL,
    "stripeSubscriptionId" TEXT,
    "stripeCustomerId" TEXT,
    "status" "SubscriptionStatusEnum" NOT NULL DEFAULT 'ACTIVE',
    "currentPeriodStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "canceledAt" TIMESTAMP(3),
    "trialEnd" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certificates" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT,
    "testResultId" TEXT,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "recipientName" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "signature" TEXT NOT NULL,
    "pdfUrl" TEXT,
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrollments" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "source" TEXT,
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_webhook_events" (
    "id" TEXT NOT NULL,
    "gateway" "PaymentGateway" NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "processed" BOOLEAN NOT NULL DEFAULT false,
    "processedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contests" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "freezeMinutes" INTEGER NOT NULL DEFAULT 15,
    "prize" TEXT,
    "difficulty" "TestDifficulty" NOT NULL DEFAULT 'MEDIUM',
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "testId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contest_participants" (
    "id" TEXT NOT NULL,
    "contestId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "penaltySeconds" INTEGER NOT NULL DEFAULT 0,
    "solvedCount" INTEGER NOT NULL DEFAULT 0,
    "rank" INTEGER,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "isDisqualified" BOOLEAN NOT NULL DEFAULT false,
    "disqualifyReason" TEXT,

    CONSTRAINT "contest_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contest_proctor_events" (
    "id" TEXT NOT NULL,
    "contestId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB,

    CONSTRAINT "contest_proctor_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_SubjectToUserExamPreference" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_SubjectToUserExamPreference_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "idx_user_role_active" ON "users"("role", "deletedAt");

-- CreateIndex
CREATE INDEX "idx_user_email_verified" ON "users"("email", "emailVerified");

-- CreateIndex
CREATE INDEX "idx_user_last_active" ON "users"("lastActive" DESC);

-- CreateIndex
CREATE INDEX "idx_user_xp_id" ON "users"("xp" DESC, "id" ASC);

-- CreateIndex
CREATE INDEX "idx_user_leaderboard" ON "users"("deletedAt", "xp" DESC, "id" ASC);

-- CreateIndex
CREATE INDEX "idx_user_username" ON "users"("username");

-- CreateIndex
CREATE INDEX "idx_user_created_at" ON "users"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_user_country_id" ON "users"("countryId");

-- CreateIndex
CREATE INDEX "user_achievements_userId_idx" ON "user_achievements"("userId");

-- CreateIndex
CREATE INDEX "user_achievements_unlockedAt_idx" ON "user_achievements"("unlockedAt");

-- CreateIndex
CREATE INDEX "idx_user_achievement_unlocked" ON "user_achievements"("userId", "unlockedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "user_achievements_userId_achievementId_key" ON "user_achievements"("userId", "achievementId");

-- CreateIndex
CREATE INDEX "idx_test_exam_published" ON "tests"("examId", "isPublished");

-- CreateIndex
CREATE INDEX "idx_test_pyq_lookup" ON "tests"("examId", "isPYQ", "pyqYear");

-- CreateIndex
CREATE INDEX "idx_test_discover" ON "tests"("isPublished", "mode", "difficulty", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_test_ai_published" ON "tests"("isAiGenerated", "isPublished");

-- CreateIndex
CREATE INDEX "idx_test_deleted_at" ON "tests"("deletedAt");

-- CreateIndex
CREATE INDEX "idx_test_search_vector" ON "tests" USING GIN ("search_vector");

-- CreateIndex
CREATE INDEX "idx_test_mode_active" ON "tests"("mode", "isPublished", "deletedAt");

-- CreateIndex
CREATE INDEX "idx_test_template" ON "tests"("templateId");

-- CreateIndex
CREATE INDEX "idx_test_title" ON "tests"("title");

-- CreateIndex
CREATE INDEX "idx_question_test" ON "questions"("testId");

-- CreateIndex
CREATE INDEX "idx_question_section" ON "questions"("sectionId");

-- CreateIndex
CREATE INDEX "idx_question_topic" ON "questions"("topicId");

-- CreateIndex
CREATE INDEX "idx_question_type" ON "questions"("type");

-- CreateIndex
CREATE INDEX "idx_question_difficulty" ON "questions"("difficulty");

-- CreateIndex
CREATE INDEX "idx_question_ai_generated" ON "questions"("isAiGenerated");

-- CreateIndex
CREATE INDEX "idx_question_bloom_level" ON "questions"("bloomLevel");

-- CreateIndex
CREATE INDEX "idx_question_test_order" ON "questions"("testId", "order");

-- CreateIndex
CREATE INDEX "idx_option_question" ON "options"("questionId");

-- CreateIndex
CREATE INDEX "idx_option_question_correct" ON "options"("questionId", "isCorrect");

-- CreateIndex
CREATE INDEX "idx_test_section_test" ON "test_sections"("testId");

-- CreateIndex
CREATE INDEX "idx_test_section_order" ON "test_sections"("testId", "order");

-- CreateIndex
CREATE INDEX "idx_result_user_test_status" ON "test_results"("userId", "testId", "status");

-- CreateIndex
CREATE INDEX "idx_result_user_status_completed" ON "test_results"("userId", "status", "completedAt" DESC);

-- CreateIndex
CREATE INDEX "idx_result_status_completed" ON "test_results"("status", "completedAt" DESC);

-- CreateIndex
CREATE INDEX "idx_result_user_status_score" ON "test_results"("userId", "status", "percentage" DESC);

-- CreateIndex
CREATE INDEX "idx_result_started_at" ON "test_results"("startedAt" DESC);

-- CreateIndex
CREATE INDEX "idx_result_test_status" ON "test_results"("testId", "status");

-- CreateIndex
CREATE INDEX "idx_result_user_test" ON "test_results"("userId", "testId");

-- CreateIndex
CREATE INDEX "idx_result_percentage" ON "test_results"("percentage");

-- CreateIndex
CREATE INDEX "idx_result_user_completed_at" ON "test_results"("userId", "completedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "test_results_userId_testId_attemptNumber_key" ON "test_results"("userId", "testId", "attemptNumber");

-- CreateIndex
CREATE INDEX "test_attempt_answers_testResultId_idx" ON "test_attempt_answers"("testResultId");

-- CreateIndex
CREATE INDEX "test_attempt_answers_questionId_idx" ON "test_attempt_answers"("questionId");

-- CreateIndex
CREATE INDEX "test_attempt_answers_isCorrect_idx" ON "test_attempt_answers"("isCorrect");

-- CreateIndex
CREATE INDEX "idx_attempt_answer_result_question" ON "test_attempt_answers"("testResultId", "questionId");

-- CreateIndex
CREATE INDEX "idx_attempt_answer_result_correct" ON "test_attempt_answers"("testResultId", "isCorrect");

-- CreateIndex
CREATE UNIQUE INDEX "test_attempt_answers_testResultId_questionId_key" ON "test_attempt_answers"("testResultId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "problems_slug_key" ON "problems"("slug");

-- CreateIndex
CREATE INDEX "idx_problem_difficulty_active" ON "problems"("difficulty", "deletedAt");

-- CreateIndex
CREATE INDEX "idx_problem_browse" ON "problems"("category", "difficulty", "deletedAt");

-- CreateIndex
CREATE INDEX "idx_problem_created_at" ON "problems"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_problem_search_vector" ON "problems" USING GIN ("search_vector");

-- CreateIndex
CREATE INDEX "idx_problem_slug" ON "problems"("slug");

-- CreateIndex
CREATE INDEX "idx_problem_listing" ON "problems"("deletedAt", "category", "difficulty", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_problem_tags" ON "problems"("deletedAt", "tags");

-- CreateIndex
CREATE INDEX "idx_submission_user" ON "problem_submissions"("userId");

-- CreateIndex
CREATE INDEX "idx_submission_problem" ON "problem_submissions"("problemId");

-- CreateIndex
CREATE INDEX "idx_submission_user_problem" ON "problem_submissions"("userId", "problemId");

-- CreateIndex
CREATE INDEX "idx_submission_user_problem_date" ON "problem_submissions"("userId", "problemId", "submittedAt" DESC);

-- CreateIndex
CREATE INDEX "idx_submission_user_status" ON "problem_submissions"("userId", "status");

-- CreateIndex
CREATE INDEX "idx_submission_status" ON "problem_submissions"("status");

-- CreateIndex
CREATE INDEX "idx_submission_submitted_at" ON "problem_submissions"("submittedAt");

-- CreateIndex
CREATE INDEX "idx_submission_language" ON "problem_submissions"("language");

-- CreateIndex
CREATE INDEX "idx_notification_user_read_time" ON "notifications"("userId", "isRead", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_notification_user_type_time" ON "notifications"("userId", "type", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_notification_created_at" ON "notifications"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_notification_user_read" ON "notifications"("userId", "isRead");

-- CreateIndex
CREATE INDEX "daily_goals_userId_idx" ON "daily_goals"("userId");

-- CreateIndex
CREATE INDEX "daily_goals_date_idx" ON "daily_goals"("date");

-- CreateIndex
CREATE INDEX "idx_daily_goal_status" ON "daily_goals"("userId", "date", "completed");

-- CreateIndex
CREATE UNIQUE INDEX "daily_goals_userId_date_key" ON "daily_goals"("userId", "date");

-- CreateIndex
CREATE INDEX "idx_activity_log_user_time" ON "activity_logs"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_activity_log_user_type_time" ON "activity_logs"("userId", "activityType", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_activity_log_entity" ON "activity_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "idx_activity_log_created_at" ON "activity_logs"("createdAt");

-- CreateIndex
CREATE INDEX "idx_activity_log_type" ON "activity_logs"("activityType");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_key" ON "refresh_tokens"("token");

-- CreateIndex
CREATE INDEX "refresh_tokens_userId_idx" ON "refresh_tokens"("userId");

-- CreateIndex
CREATE INDEX "refresh_tokens_token_idx" ON "refresh_tokens"("token");

-- CreateIndex
CREATE INDEX "refresh_tokens_expiresAt_idx" ON "refresh_tokens"("expiresAt");

-- CreateIndex
CREATE INDEX "idx_refresh_token_user_created_at" ON "refresh_tokens"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "idx_refresh_token_user_expires" ON "refresh_tokens"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "idx_refresh_token_used" ON "refresh_tokens"("usedAt");

-- CreateIndex
CREATE UNIQUE INDEX "user_sessions_sessionToken_key" ON "user_sessions"("sessionToken");

-- CreateIndex
CREATE INDEX "idx_session_token" ON "user_sessions"("sessionToken");

-- CreateIndex
CREATE INDEX "idx_session_validation" ON "user_sessions"("userId", "expiresAt", "isRevoked");

-- CreateIndex
CREATE INDEX "idx_session_active_recent" ON "user_sessions"("userId", "isRevoked", "lastUsedAt" DESC);

-- CreateIndex
CREATE INDEX "idx_session_user_active" ON "user_sessions"("userId", "isRevoked");

-- CreateIndex
CREATE INDEX "idx_audit_log_user_time" ON "audit_logs"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_audit_log_action_severity_time" ON "audit_logs"("action", "severity", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_audit_log_entity_time" ON "audit_logs"("entityType", "entityId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "idx_audit_log_entity" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "idx_audit_log_created" ON "audit_logs"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "pyqs_examType_year_idx" ON "pyqs"("examType", "year");

-- CreateIndex
CREATE INDEX "pyqs_examId_idx" ON "pyqs"("examId");

-- CreateIndex
CREATE INDEX "pyqs_subjectId_idx" ON "pyqs"("subjectId");

-- CreateIndex
CREATE INDEX "pyqs_subjectName_idx" ON "pyqs"("subjectName");

-- CreateIndex
CREATE INDEX "pyqs_difficulty_idx" ON "pyqs"("difficulty");

-- CreateIndex
CREATE INDEX "pyqs_examType_difficulty_year_idx" ON "pyqs"("examType", "difficulty", "year");

-- CreateIndex
CREATE INDEX "idx_pyq_exam_year" ON "pyqs"("examId", "year" DESC);

-- CreateIndex
CREATE INDEX "idx_pyq_subject_year" ON "pyqs"("subjectId", "year" DESC);

-- CreateIndex
CREATE INDEX "formulas_examType_subjectId_idx" ON "formulas"("examType", "subjectId");

-- CreateIndex
CREATE INDEX "formulas_subjectId_idx" ON "formulas"("subjectId");

-- CreateIndex
CREATE INDEX "formulas_topic_idx" ON "formulas"("topic");

-- CreateIndex
CREATE INDEX "formulas_examType_topic_idx" ON "formulas"("examType", "topic");

-- CreateIndex
CREATE INDEX "revision_notes_examType_subjectId_idx" ON "revision_notes"("examType", "subjectId");

-- CreateIndex
CREATE INDEX "revision_notes_subjectId_idx" ON "revision_notes"("subjectId");

-- CreateIndex
CREATE INDEX "revision_notes_topic_idx" ON "revision_notes"("topic");

-- CreateIndex
CREATE INDEX "revision_notes_examType_topic_idx" ON "revision_notes"("examType", "topic");

-- CreateIndex
CREATE UNIQUE INDEX "countries_code_key" ON "countries"("code");

-- CreateIndex
CREATE INDEX "countries_code_idx" ON "countries"("code");

-- CreateIndex
CREATE INDEX "countries_isActive_idx" ON "countries"("isActive");

-- CreateIndex
CREATE INDEX "countries_name_idx" ON "countries"("name");

-- CreateIndex
CREATE UNIQUE INDEX "exams_slug_key" ON "exams"("slug");

-- CreateIndex
CREATE INDEX "exams_countryId_idx" ON "exams"("countryId");

-- CreateIndex
CREATE INDEX "exams_slug_idx" ON "exams"("slug");

-- CreateIndex
CREATE INDEX "exams_isActive_idx" ON "exams"("isActive");

-- CreateIndex
CREATE INDEX "idx_exam_deleted_at" ON "exams"("deletedAt");

-- CreateIndex
CREATE INDEX "idx_exam_name" ON "exams"("name");

-- CreateIndex
CREATE INDEX "idx_exam_search_vector" ON "exams" USING GIN ("search_vector");

-- CreateIndex
CREATE INDEX "idx_exam_listing" ON "exams"("deletedAt", "isActive", "name");

-- CreateIndex
CREATE UNIQUE INDEX "subjects_slug_key" ON "subjects"("slug");

-- CreateIndex
CREATE INDEX "subjects_examId_idx" ON "subjects"("examId");

-- CreateIndex
CREATE INDEX "subjects_slug_idx" ON "subjects"("slug");

-- CreateIndex
CREATE INDEX "idx_subject_deleted_at" ON "subjects"("deletedAt");

-- CreateIndex
CREATE INDEX "idx_subject_name" ON "subjects"("name");

-- CreateIndex
CREATE INDEX "idx_subject_exam_active_sort" ON "subjects"("examId", "deletedAt", "name");

-- CreateIndex
CREATE UNIQUE INDEX "topics_slug_key" ON "topics"("slug");

-- CreateIndex
CREATE INDEX "topics_subjectId_idx" ON "topics"("subjectId");

-- CreateIndex
CREATE INDEX "topics_slug_idx" ON "topics"("slug");

-- CreateIndex
CREATE INDEX "idx_topic_deleted_at" ON "topics"("deletedAt");

-- CreateIndex
CREATE INDEX "idx_topic_name" ON "topics"("name");

-- CreateIndex
CREATE INDEX "idx_topic_subject_order" ON "topics"("subjectId", "order");

-- CreateIndex
CREATE INDEX "test_templates_examId_idx" ON "test_templates"("examId");

-- CreateIndex
CREATE INDEX "test_templates_subjectId_idx" ON "test_templates"("subjectId");

-- CreateIndex
CREATE INDEX "test_templates_difficulty_idx" ON "test_templates"("difficulty");

-- CreateIndex
CREATE INDEX "test_templates_mode_idx" ON "test_templates"("mode");

-- CreateIndex
CREATE INDEX "test_templates_isPublished_idx" ON "test_templates"("isPublished");

-- CreateIndex
CREATE INDEX "test_templates_createdBy_idx" ON "test_templates"("createdBy");

-- CreateIndex
CREATE INDEX "idx_test_template_exam_published" ON "test_templates"("examId", "isPublished");

-- CreateIndex
CREATE INDEX "idx_test_template_subject_published" ON "test_templates"("subjectId", "isPublished");

-- CreateIndex
CREATE UNIQUE INDEX "user_exam_preferences_userId_key" ON "user_exam_preferences"("userId");

-- CreateIndex
CREATE INDEX "user_exam_preferences_userId_idx" ON "user_exam_preferences"("userId");

-- CreateIndex
CREATE INDEX "user_exam_preferences_examId_idx" ON "user_exam_preferences"("examId");

-- CreateIndex
CREATE INDEX "idx_user_exam_pref_country_id" ON "user_exam_preferences"("countryId");

-- CreateIndex
CREATE INDEX "ai_chat_sessions_userId_idx" ON "ai_chat_sessions"("userId");

-- CreateIndex
CREATE INDEX "ai_chat_sessions_updatedAt_idx" ON "ai_chat_sessions"("updatedAt");

-- CreateIndex
CREATE INDEX "idx_ai_session_user_updated_at" ON "ai_chat_sessions"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "ai_chat_messages_sessionId_idx" ON "ai_chat_messages"("sessionId");

-- CreateIndex
CREATE INDEX "ai_chat_messages_createdAt_idx" ON "ai_chat_messages"("createdAt");

-- CreateIndex
CREATE INDEX "idx_ai_message_session_time" ON "ai_chat_messages"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "question_bookmarks_userId_idx" ON "question_bookmarks"("userId");

-- CreateIndex
CREATE INDEX "question_bookmarks_questionId_idx" ON "question_bookmarks"("questionId");

-- CreateIndex
CREATE INDEX "idx_bookmark_user_created" ON "question_bookmarks"("userId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "question_bookmarks_userId_questionId_key" ON "question_bookmarks"("userId", "questionId");

-- CreateIndex
CREATE INDEX "topic_performances_userId_idx" ON "topic_performances"("userId");

-- CreateIndex
CREATE INDEX "topic_performances_accuracy_idx" ON "topic_performances"("accuracy");

-- CreateIndex
CREATE INDEX "topic_performances_strengthLevel_idx" ON "topic_performances"("strengthLevel");

-- CreateIndex
CREATE INDEX "idx_topic_perf_user_accuracy" ON "topic_performances"("userId", "accuracy");

-- CreateIndex
CREATE INDEX "idx_topic_perf_user_last_attempt" ON "topic_performances"("userId", "lastAttemptAt");

-- CreateIndex
CREATE INDEX "idx_topic_perf_user_attempts_accuracy" ON "topic_performances"("userId", "totalAttempts", "accuracy");

-- CreateIndex
CREATE UNIQUE INDEX "topic_performances_userId_topicId_key" ON "topic_performances"("userId", "topicId");

-- CreateIndex
CREATE UNIQUE INDEX "verification_tokens_userId_key" ON "verification_tokens"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "verification_tokens_token_key" ON "verification_tokens"("token");

-- CreateIndex
CREATE INDEX "verification_tokens_userId_idx" ON "verification_tokens"("userId");

-- CreateIndex
CREATE INDEX "verification_tokens_expiresAt_idx" ON "verification_tokens"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_key" ON "password_reset_tokens"("token");

-- CreateIndex
CREATE INDEX "password_reset_tokens_userId_idx" ON "password_reset_tokens"("userId");

-- CreateIndex
CREATE INDEX "password_reset_tokens_token_idx" ON "password_reset_tokens"("token");

-- CreateIndex
CREATE INDEX "password_reset_tokens_expiresAt_idx" ON "password_reset_tokens"("expiresAt");

-- CreateIndex
CREATE INDEX "experiments_status_idx" ON "experiments"("status");

-- CreateIndex
CREATE INDEX "experiments_createdAt_idx" ON "experiments"("createdAt");

-- CreateIndex
CREATE INDEX "experiment_variants_experimentId_idx" ON "experiment_variants"("experimentId");

-- CreateIndex
CREATE INDEX "experiment_variants_isControl_idx" ON "experiment_variants"("isControl");

-- CreateIndex
CREATE INDEX "experiment_assignments_userId_idx" ON "experiment_assignments"("userId");

-- CreateIndex
CREATE INDEX "experiment_assignments_experimentId_idx" ON "experiment_assignments"("experimentId");

-- CreateIndex
CREATE INDEX "experiment_assignments_variantId_idx" ON "experiment_assignments"("variantId");

-- CreateIndex
CREATE UNIQUE INDEX "experiment_assignments_userId_experimentId_key" ON "experiment_assignments"("userId", "experimentId");

-- CreateIndex
CREATE INDEX "experiment_events_experimentId_variant_idx" ON "experiment_events"("experimentId", "variant");

-- CreateIndex
CREATE INDEX "experiment_events_userId_idx" ON "experiment_events"("userId");

-- CreateIndex
CREATE INDEX "experiment_events_createdAt_idx" ON "experiment_events"("createdAt");

-- CreateIndex
CREATE INDEX "idx_experiment_event" ON "experiment_events"("experimentId", "event");

-- CreateIndex
CREATE INDEX "question_banks_examId_idx" ON "question_banks"("examId");

-- CreateIndex
CREATE INDEX "question_banks_subjectId_idx" ON "question_banks"("subjectId");

-- CreateIndex
CREATE INDEX "question_banks_status_idx" ON "question_banks"("status");

-- CreateIndex
CREATE INDEX "question_banks_createdBy_idx" ON "question_banks"("createdBy");

-- CreateIndex
CREATE INDEX "canonical_questions_bankId_status_idx" ON "canonical_questions"("bankId", "status");

-- CreateIndex
CREATE INDEX "canonical_questions_type_status_difficulty_language_idx" ON "canonical_questions"("type", "status", "difficulty", "language");

-- CreateIndex
CREATE INDEX "canonical_questions_status_createdAt_idx" ON "canonical_questions"("status", "createdAt");

-- CreateIndex
CREATE INDEX "canonical_questions_isAiGenerated_idx" ON "canonical_questions"("isAiGenerated");

-- CreateIndex
CREATE INDEX "canonical_questions_qualityScore_idx" ON "canonical_questions"("qualityScore");

-- CreateIndex
CREATE INDEX "canonical_questions_createdBy_idx" ON "canonical_questions"("createdBy");

-- CreateIndex
CREATE INDEX "question_versions_questionId_idx" ON "question_versions"("questionId");

-- CreateIndex
CREATE INDEX "question_versions_similarityHash_idx" ON "question_versions"("similarityHash");

-- CreateIndex
CREATE INDEX "question_versions_changedBy_idx" ON "question_versions"("changedBy");

-- CreateIndex
CREATE UNIQUE INDEX "question_versions_questionId_versionNumber_key" ON "question_versions"("questionId", "versionNumber");

-- CreateIndex
CREATE INDEX "question_options_questionId_isCorrect_idx" ON "question_options"("questionId", "isCorrect");

-- CreateIndex
CREATE UNIQUE INDEX "concepts_slug_key" ON "concepts"("slug");

-- CreateIndex
CREATE INDEX "concepts_subjectId_idx" ON "concepts"("subjectId");

-- CreateIndex
CREATE INDEX "concepts_type_idx" ON "concepts"("type");

-- CreateIndex
CREATE INDEX "concepts_name_idx" ON "concepts"("name");

-- CreateIndex
CREATE INDEX "concept_prerequisites_prerequisiteId_idx" ON "concept_prerequisites"("prerequisiteId");

-- CreateIndex
CREATE UNIQUE INDEX "concept_prerequisites_conceptId_prerequisiteId_key" ON "concept_prerequisites"("conceptId", "prerequisiteId");

-- CreateIndex
CREATE INDEX "question_concepts_conceptId_idx" ON "question_concepts"("conceptId");

-- CreateIndex
CREATE UNIQUE INDEX "question_concepts_questionId_conceptId_key" ON "question_concepts"("questionId", "conceptId");

-- CreateIndex
CREATE INDEX "question_topics_topicId_idx" ON "question_topics"("topicId");

-- CreateIndex
CREATE UNIQUE INDEX "question_topics_questionId_topicId_key" ON "question_topics"("questionId", "topicId");

-- CreateIndex
CREATE INDEX "question_assets_questionId_idx" ON "question_assets"("questionId");

-- CreateIndex
CREATE INDEX "question_similarity_hashes_questionId_idx" ON "question_similarity_hashes"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "question_similarity_hashes_hash_model_key" ON "question_similarity_hashes"("hash", "model");

-- CreateIndex
CREATE INDEX "question_quality_metrics_questionId_idx" ON "question_quality_metrics"("questionId");

-- CreateIndex
CREATE INDEX "question_reviews_questionId_status_idx" ON "question_reviews"("questionId", "status");

-- CreateIndex
CREATE INDEX "question_reviews_reviewerId_idx" ON "question_reviews"("reviewerId");

-- CreateIndex
CREATE INDEX "question_flags_questionId_resolved_idx" ON "question_flags"("questionId", "resolved");

-- CreateIndex
CREATE INDEX "question_flags_userId_idx" ON "question_flags"("userId");

-- CreateIndex
CREATE INDEX "test_blueprints_examId_subjectId_idx" ON "test_blueprints"("examId", "subjectId");

-- CreateIndex
CREATE INDEX "test_blueprints_subjectId_idx" ON "test_blueprints"("subjectId");

-- CreateIndex
CREATE INDEX "test_blueprints_isActive_idx" ON "test_blueprints"("isActive");

-- CreateIndex
CREATE INDEX "test_blueprints_createdBy_idx" ON "test_blueprints"("createdBy");

-- CreateIndex
CREATE INDEX "test_blueprint_sections_blueprintId_idx" ON "test_blueprint_sections"("blueprintId");

-- CreateIndex
CREATE INDEX "test_blueprint_topic_rules_topicId_idx" ON "test_blueprint_topic_rules"("topicId");

-- CreateIndex
CREATE UNIQUE INDEX "test_blueprint_topic_rules_blueprintId_topicId_key" ON "test_blueprint_topic_rules"("blueprintId", "topicId");

-- CreateIndex
CREATE UNIQUE INDEX "exam_scoring_policies_examId_key" ON "exam_scoring_policies"("examId");

-- CreateIndex
CREATE INDEX "exam_scoring_policies_examId_idx" ON "exam_scoring_policies"("examId");

-- CreateIndex
CREATE INDEX "test_sessions_userId_testId_status_idx" ON "test_sessions"("userId", "testId", "status");

-- CreateIndex
CREATE INDEX "test_sessions_userId_startedAt_idx" ON "test_sessions"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "test_sessions_testId_status_idx" ON "test_sessions"("testId", "status");

-- CreateIndex
CREATE INDEX "idx_session_user_expires_status" ON "test_sessions"("userId", "expiresAt", "status");

-- CreateIndex
CREATE INDEX "test_session_items_sessionId_idx" ON "test_session_items"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "test_session_items_sessionId_questionId_key" ON "test_session_items"("sessionId", "questionId");

-- CreateIndex
CREATE INDEX "test_attempts_userId_testId_status_idx" ON "test_attempts"("userId", "testId", "status");

-- CreateIndex
CREATE INDEX "test_attempts_userId_completedAt_idx" ON "test_attempts"("userId", "completedAt");

-- CreateIndex
CREATE INDEX "test_attempts_sessionId_idx" ON "test_attempts"("sessionId");

-- CreateIndex
CREATE INDEX "test_attempts_testId_status_idx" ON "test_attempts"("testId", "status");

-- CreateIndex
CREATE INDEX "question_attempts_attemptId_idx" ON "question_attempts"("attemptId");

-- CreateIndex
CREATE INDEX "question_attempts_questionId_idx" ON "question_attempts"("questionId");

-- CreateIndex
CREATE INDEX "question_responses_userId_completedAt_idx" ON "question_responses"("userId", "completedAt");

-- CreateIndex
CREATE INDEX "question_responses_questionId_isCorrect_completedAt_idx" ON "question_responses"("questionId", "isCorrect", "completedAt");

-- CreateIndex
CREATE INDEX "question_responses_examId_subjectId_topicId_completedAt_idx" ON "question_responses"("examId", "subjectId", "topicId", "completedAt");

-- CreateIndex
CREATE INDEX "question_responses_userId_testId_idx" ON "question_responses"("userId", "testId");

-- CreateIndex
CREATE INDEX "idx_qr_user_exam_subject" ON "question_responses"("userId", "examId", "subjectId");

-- CreateIndex
CREATE INDEX "question_responses_attemptId_idx" ON "question_responses"("attemptId");

-- CreateIndex
CREATE INDEX "idx_qr_user_correct" ON "question_responses"("userId", "isCorrect");

-- CreateIndex
CREATE INDEX "attempt_snapshots_attemptId_idx" ON "attempt_snapshots"("attemptId");

-- CreateIndex
CREATE INDEX "test_attempt_events_userId_createdAt_idx" ON "test_attempt_events"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "test_attempt_events_attemptId_idx" ON "test_attempt_events"("attemptId");

-- CreateIndex
CREATE INDEX "test_attempt_events_sessionId_idx" ON "test_attempt_events"("sessionId");

-- CreateIndex
CREATE INDEX "test_attempt_events_eventType_idx" ON "test_attempt_events"("eventType");

-- CreateIndex
CREATE INDEX "user_topic_mastery_userId_accuracy_idx" ON "user_topic_mastery"("userId", "accuracy");

-- CreateIndex
CREATE INDEX "user_topic_mastery_userId_lastAttemptAt_idx" ON "user_topic_mastery"("userId", "lastAttemptAt");

-- CreateIndex
CREATE INDEX "user_topic_mastery_userId_masteryScore_idx" ON "user_topic_mastery"("userId", "masteryScore");

-- CreateIndex
CREATE UNIQUE INDEX "user_topic_mastery_userId_topicId_key" ON "user_topic_mastery"("userId", "topicId");

-- CreateIndex
CREATE INDEX "user_concept_mastery_userId_masteryScore_idx" ON "user_concept_mastery"("userId", "masteryScore");

-- CreateIndex
CREATE UNIQUE INDEX "user_concept_mastery_userId_conceptId_key" ON "user_concept_mastery"("userId", "conceptId");

-- CreateIndex
CREATE INDEX "user_exam_mastery_userId_readinessScore_idx" ON "user_exam_mastery"("userId", "readinessScore");

-- CreateIndex
CREATE UNIQUE INDEX "user_exam_mastery_userId_examId_key" ON "user_exam_mastery"("userId", "examId");

-- CreateIndex
CREATE INDEX "user_daily_stats_userId_date_idx" ON "user_daily_stats"("userId", "date");

-- CreateIndex
CREATE INDEX "idx_daily_stats_user_date_desc" ON "user_daily_stats"("userId", "date" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "user_daily_stats_userId_date_key" ON "user_daily_stats"("userId", "date");

-- CreateIndex
CREATE INDEX "user_performance_snapshots_userId_snapshotDate_idx" ON "user_performance_snapshots"("userId", "snapshotDate");

-- CreateIndex
CREATE INDEX "idx_perf_snapshot_user_date_desc" ON "user_performance_snapshots"("userId", "snapshotDate" DESC);

-- CreateIndex
CREATE INDEX "score_predictions_userId_examId_idx" ON "score_predictions"("userId", "examId");

-- CreateIndex
CREATE INDEX "score_predictions_createdAt_idx" ON "score_predictions"("createdAt");

-- CreateIndex
CREATE INDEX "rank_predictions_userId_examId_idx" ON "rank_predictions"("userId", "examId");

-- CreateIndex
CREATE INDEX "rank_predictions_createdAt_idx" ON "rank_predictions"("createdAt");

-- CreateIndex
CREATE INDEX "percentile_tables_examId_percentile_idx" ON "percentile_tables"("examId", "percentile");

-- CreateIndex
CREATE UNIQUE INDEX "percentile_tables_examId_score_key" ON "percentile_tables"("examId", "score");

-- CreateIndex
CREATE INDEX "learning_velocity_events_userId_createdAt_idx" ON "learning_velocity_events"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "learning_velocity_events_topicId_idx" ON "learning_velocity_events"("topicId");

-- CreateIndex
CREATE INDEX "learning_velocity_events_conceptId_idx" ON "learning_velocity_events"("conceptId");

-- CreateIndex
CREATE INDEX "idx_velocity_user_type_time" ON "learning_velocity_events"("userId", "eventType", "createdAt");

-- CreateIndex
CREATE INDEX "idx_user_area_snapshot_type_time" ON "user_area_snapshots"("userId", "type", "capturedAt" DESC);

-- CreateIndex
CREATE INDEX "user_area_snapshots_userId_capturedAt_idx" ON "user_area_snapshots"("userId", "capturedAt" DESC);

-- CreateIndex
CREATE INDEX "recommendation_requests_userId_type_createdAt_idx" ON "recommendation_requests"("userId", "type", "createdAt");

-- CreateIndex
CREATE INDEX "recommendation_results_userId_type_priorityScore_idx" ON "recommendation_results"("userId", "type", "priorityScore");

-- CreateIndex
CREATE INDEX "recommendation_results_requestId_idx" ON "recommendation_results"("requestId");

-- CreateIndex
CREATE INDEX "recommendation_results_expiry_idx" ON "recommendation_results"("expiry");

-- CreateIndex
CREATE INDEX "idx_recommendation_user_expiry" ON "recommendation_results"("userId", "expiry");

-- CreateIndex
CREATE INDEX "idx_recommendation_user_priority" ON "recommendation_results"("userId", "priorityScore" DESC);

-- CreateIndex
CREATE INDEX "learning_plans_userId_status_idx" ON "learning_plans"("userId", "status");

-- CreateIndex
CREATE INDEX "learning_plan_items_planId_completed_idx" ON "learning_plan_items"("planId", "completed");

-- CreateIndex
CREATE INDEX "spaced_repetition_schedules_nextReview_idx" ON "spaced_repetition_schedules"("nextReview");

-- CreateIndex
CREATE INDEX "spaced_repetition_schedules_userId_idx" ON "spaced_repetition_schedules"("userId");

-- CreateIndex
CREATE INDEX "idx_srs_user_next_review" ON "spaced_repetition_schedules"("userId", "nextReview");

-- CreateIndex
CREATE UNIQUE INDEX "idx_srs_topic" ON "spaced_repetition_schedules"("userId", "topicId");

-- CreateIndex
CREATE UNIQUE INDEX "idx_srs_concept" ON "spaced_repetition_schedules"("userId", "conceptId");

-- CreateIndex
CREATE INDEX "user_goals_userId_completed_idx" ON "user_goals"("userId", "completed");

-- CreateIndex
CREATE INDEX "idx_user_goal_type_deadline" ON "user_goals"("userId", "type", "deadline");

-- CreateIndex
CREATE INDEX "recommendation_feedback_userId_createdAt_idx" ON "recommendation_feedback"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "recommendation_feedback_recommendationId_idx" ON "recommendation_feedback"("recommendationId");

-- CreateIndex
CREATE UNIQUE INDEX "ai_providers_name_key" ON "ai_providers"("name");

-- CreateIndex
CREATE INDEX "ai_providers_status_idx" ON "ai_providers"("status");

-- CreateIndex
CREATE INDEX "ai_models_providerId_idx" ON "ai_models"("providerId");

-- CreateIndex
CREATE INDEX "ai_models_type_idx" ON "ai_models"("type");

-- CreateIndex
CREATE INDEX "ai_models_isActive_idx" ON "ai_models"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "ai_models_providerId_modelId_key" ON "ai_models"("providerId", "modelId");

-- CreateIndex
CREATE UNIQUE INDEX "prompt_templates_name_key" ON "prompt_templates"("name");

-- CreateIndex
CREATE INDEX "prompt_templates_name_idx" ON "prompt_templates"("name");

-- CreateIndex
CREATE INDEX "prompt_templates_isActive_idx" ON "prompt_templates"("isActive");

-- CreateIndex
CREATE INDEX "ai_generation_requests_userId_createdAt_idx" ON "ai_generation_requests"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_generation_requests_providerId_modelId_createdAt_idx" ON "ai_generation_requests"("providerId", "modelId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_generation_requests_status_createdAt_idx" ON "ai_generation_requests"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ai_generation_outputs_generationRequestId_idx" ON "ai_generation_outputs"("generationRequestId");

-- CreateIndex
CREATE INDEX "ai_generation_validations_generationRequestId_idx" ON "ai_generation_validations"("generationRequestId");

-- CreateIndex
CREATE INDEX "ai_guardrail_decisions_generationRequestId_idx" ON "ai_guardrail_decisions"("generationRequestId");

-- CreateIndex
CREATE INDEX "ai_cost_logs_userId_createdAt_idx" ON "ai_cost_logs"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_cost_logs_providerId_modelId_createdAt_idx" ON "ai_cost_logs"("providerId", "modelId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_eval_results_evalSetId_modelId_idx" ON "ai_eval_results"("evalSetId", "modelId");

-- CreateIndex
CREATE INDEX "ai_eval_results_createdAt_idx" ON "ai_eval_results"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ebooks_slug_key" ON "ebooks"("slug");

-- CreateIndex
CREATE INDEX "ebooks_category_idx" ON "ebooks"("category");

-- CreateIndex
CREATE INDEX "ebooks_slug_idx" ON "ebooks"("slug");

-- CreateIndex
CREATE INDEX "ebooks_author_idx" ON "ebooks"("author");

-- CreateIndex
CREATE INDEX "idx_ebook_published" ON "ebooks"("publishedAt" DESC);

-- CreateIndex
CREATE INDEX "idx_ebook_cat_diff" ON "ebooks"("category", "difficulty");

-- CreateIndex
CREATE INDEX "ebook_chapters_ebookId_idx" ON "ebook_chapters"("ebookId");

-- CreateIndex
CREATE UNIQUE INDEX "ebook_chapters_ebookId_order_key" ON "ebook_chapters"("ebookId", "order");

-- CreateIndex
CREATE INDEX "ebook_highlights_userId_ebookId_idx" ON "ebook_highlights"("userId", "ebookId");

-- CreateIndex
CREATE INDEX "ebook_highlights_chapterId_idx" ON "ebook_highlights"("chapterId");

-- CreateIndex
CREATE INDEX "ebook_reading_progress_userId_idx" ON "ebook_reading_progress"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ebook_reading_progress_userId_ebookId_key" ON "ebook_reading_progress"("userId", "ebookId");

-- CreateIndex
CREATE UNIQUE INDEX "carts_userId_key" ON "carts"("userId");

-- CreateIndex
CREATE INDEX "carts_userId_idx" ON "carts"("userId");

-- CreateIndex
CREATE INDEX "cart_items_cartId_idx" ON "cart_items"("cartId");

-- CreateIndex
CREATE INDEX "cart_items_courseId_idx" ON "cart_items"("courseId");

-- CreateIndex
CREATE INDEX "idx_cart_item_cart_added" ON "cart_items"("cartId", "addedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "cart_items_cartId_courseId_key" ON "cart_items"("cartId", "courseId");

-- CreateIndex
CREATE UNIQUE INDEX "orders_idempotencyKey_key" ON "orders"("idempotencyKey");

-- CreateIndex
CREATE INDEX "orders_userId_status_idx" ON "orders"("userId", "status");

-- CreateIndex
CREATE INDEX "orders_userId_createdAt_idx" ON "orders"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "orders_status_createdAt_idx" ON "orders"("status", "createdAt");

-- CreateIndex
CREATE INDEX "orders_gatewayOrderId_idx" ON "orders"("gatewayOrderId");

-- CreateIndex
CREATE INDEX "orders_idempotencyKey_idx" ON "orders"("idempotencyKey");

-- CreateIndex
CREATE INDEX "idx_order_user_status_created" ON "orders"("userId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "order_items_orderId_idx" ON "order_items"("orderId");

-- CreateIndex
CREATE INDEX "order_items_courseId_idx" ON "order_items"("courseId");

-- CreateIndex
CREATE INDEX "idx_order_item_order_course" ON "order_items"("orderId", "courseId");

-- CreateIndex
CREATE UNIQUE INDEX "coupons_code_key" ON "coupons"("code");

-- CreateIndex
CREATE INDEX "coupons_code_idx" ON "coupons"("code");

-- CreateIndex
CREATE INDEX "coupons_isActive_expiresAt_idx" ON "coupons"("isActive", "expiresAt");

-- CreateIndex
CREATE INDEX "coupon_usages_userId_idx" ON "coupon_usages"("userId");

-- CreateIndex
CREATE INDEX "coupon_usages_couponId_idx" ON "coupon_usages"("couponId");

-- CreateIndex
CREATE UNIQUE INDEX "coupon_usages_couponId_userId_key" ON "coupon_usages"("couponId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_tiers_slug_key" ON "subscription_tiers"("slug");

-- CreateIndex
CREATE INDEX "subscription_tiers_isActive_displayOrder_idx" ON "subscription_tiers"("isActive", "displayOrder");

-- CreateIndex
CREATE INDEX "subscription_tiers_slug_idx" ON "subscription_tiers"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_stripeSubscriptionId_key" ON "subscriptions"("stripeSubscriptionId");

-- CreateIndex
CREATE INDEX "subscriptions_userId_status_idx" ON "subscriptions"("userId", "status");

-- CreateIndex
CREATE INDEX "subscriptions_userId_idx" ON "subscriptions"("userId");

-- CreateIndex
CREATE INDEX "subscriptions_stripeSubscriptionId_idx" ON "subscriptions"("stripeSubscriptionId");

-- CreateIndex
CREATE INDEX "subscriptions_status_currentPeriodEnd_idx" ON "subscriptions"("status", "currentPeriodEnd");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_code_key" ON "certificates"("code");

-- CreateIndex
CREATE INDEX "certificates_userId_isRevoked_idx" ON "certificates"("userId", "isRevoked");

-- CreateIndex
CREATE INDEX "certificates_code_idx" ON "certificates"("code");

-- CreateIndex
CREATE INDEX "certificates_userId_issuedAt_idx" ON "certificates"("userId", "issuedAt" DESC);

-- CreateIndex
CREATE INDEX "idx_certificate_course" ON "certificates"("courseId");

-- CreateIndex
CREATE INDEX "enrollments_userId_status_idx" ON "enrollments"("userId", "status");

-- CreateIndex
CREATE INDEX "enrollments_courseId_idx" ON "enrollments"("courseId");

-- CreateIndex
CREATE INDEX "enrollments_userId_completedAt_idx" ON "enrollments"("userId", "completedAt");

-- CreateIndex
CREATE INDEX "idx_enrollment_user_course_status" ON "enrollments"("userId", "courseId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "enrollments_userId_courseId_key" ON "enrollments"("userId", "courseId");

-- CreateIndex
CREATE UNIQUE INDEX "payment_webhook_events_eventId_key" ON "payment_webhook_events"("eventId");

-- CreateIndex
CREATE INDEX "payment_webhook_events_gateway_eventType_idx" ON "payment_webhook_events"("gateway", "eventType");

-- CreateIndex
CREATE INDEX "payment_webhook_events_processed_idx" ON "payment_webhook_events"("processed");

-- CreateIndex
CREATE INDEX "payment_webhook_events_eventId_idx" ON "payment_webhook_events"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "contests_slug_key" ON "contests"("slug");

-- CreateIndex
CREATE INDEX "contests_startTime_endTime_isPublished_idx" ON "contests"("startTime", "endTime", "isPublished");

-- CreateIndex
CREATE INDEX "contests_slug_idx" ON "contests"("slug");

-- CreateIndex
CREATE INDEX "contest_participants_contestId_score_penaltySeconds_idx" ON "contest_participants"("contestId", "score" DESC, "penaltySeconds" ASC);

-- CreateIndex
CREATE INDEX "contest_participants_userId_idx" ON "contest_participants"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "contest_participants_contestId_userId_key" ON "contest_participants"("contestId", "userId");

-- CreateIndex
CREATE INDEX "contest_proctor_events_contestId_userId_eventType_idx" ON "contest_proctor_events"("contestId", "userId", "eventType");

-- CreateIndex
CREATE INDEX "contest_proctor_events_userId_timestamp_idx" ON "contest_proctor_events"("userId", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "_SubjectToUserExamPreference_B_index" ON "_SubjectToUserExamPreference"("B");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "countries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_achievements" ADD CONSTRAINT "user_achievements_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tests" ADD CONSTRAINT "tests_examId_fkey" FOREIGN KEY ("examId") REFERENCES "exams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "test_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_testId_fkey" FOREIGN KEY ("testId") REFERENCES "tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "options" ADD CONSTRAINT "options_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_sections" ADD CONSTRAINT "test_sections_testId_fkey" FOREIGN KEY ("testId") REFERENCES "tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_testId_fkey" FOREIGN KEY ("testId") REFERENCES "tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_attempt_answers" ADD CONSTRAINT "test_attempt_answers_testResultId_fkey" FOREIGN KEY ("testResultId") REFERENCES "test_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_attempt_answers" ADD CONSTRAINT "test_attempt_answers_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "problem_submissions" ADD CONSTRAINT "problem_submissions_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "problem_submissions" ADD CONSTRAINT "problem_submissions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_goals" ADD CONSTRAINT "daily_goals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pyqs" ADD CONSTRAINT "pyqs_examId_fkey" FOREIGN KEY ("examId") REFERENCES "exams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pyqs" ADD CONSTRAINT "pyqs_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subjects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formulas" ADD CONSTRAINT "formulas_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subjects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revision_notes" ADD CONSTRAINT "revision_notes_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subjects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "countries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_examId_fkey" FOREIGN KEY ("examId") REFERENCES "exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topics" ADD CONSTRAINT "topics_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_templates" ADD CONSTRAINT "test_templates_examId_fkey" FOREIGN KEY ("examId") REFERENCES "exams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_templates" ADD CONSTRAINT "test_templates_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subjects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_exam_preferences" ADD CONSTRAINT "user_exam_preferences_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "countries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_exam_preferences" ADD CONSTRAINT "user_exam_preferences_examId_fkey" FOREIGN KEY ("examId") REFERENCES "exams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_exam_preferences" ADD CONSTRAINT "user_exam_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_chat_sessions" ADD CONSTRAINT "ai_chat_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_chat_messages" ADD CONSTRAINT "ai_chat_messages_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ai_chat_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bookmarks" ADD CONSTRAINT "question_bookmarks_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bookmarks" ADD CONSTRAINT "question_bookmarks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topic_performances" ADD CONSTRAINT "topic_performances_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_tokens" ADD CONSTRAINT "verification_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_variants" ADD CONSTRAINT "experiment_variants_experimentId_fkey" FOREIGN KEY ("experimentId") REFERENCES "experiments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_assignments" ADD CONSTRAINT "experiment_assignments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_assignments" ADD CONSTRAINT "experiment_assignments_experimentId_fkey" FOREIGN KEY ("experimentId") REFERENCES "experiments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_assignments" ADD CONSTRAINT "experiment_assignments_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "experiment_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_events" ADD CONSTRAINT "experiment_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_events" ADD CONSTRAINT "experiment_events_experimentId_fkey" FOREIGN KEY ("experimentId") REFERENCES "experiments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "canonical_questions" ADD CONSTRAINT "canonical_questions_bankId_fkey" FOREIGN KEY ("bankId") REFERENCES "question_banks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_versions" ADD CONSTRAINT "question_versions_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "canonical_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_options" ADD CONSTRAINT "question_options_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "canonical_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concept_prerequisites" ADD CONSTRAINT "concept_prerequisites_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concept_prerequisites" ADD CONSTRAINT "concept_prerequisites_prerequisiteId_fkey" FOREIGN KEY ("prerequisiteId") REFERENCES "concepts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_concepts" ADD CONSTRAINT "question_concepts_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "canonical_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_concepts" ADD CONSTRAINT "question_concepts_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_topics" ADD CONSTRAINT "question_topics_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "canonical_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_topics" ADD CONSTRAINT "question_topics_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_assets" ADD CONSTRAINT "question_assets_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "canonical_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_similarity_hashes" ADD CONSTRAINT "question_similarity_hashes_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "canonical_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_quality_metrics" ADD CONSTRAINT "question_quality_metrics_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "canonical_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_reviews" ADD CONSTRAINT "question_reviews_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "canonical_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_flags" ADD CONSTRAINT "question_flags_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "canonical_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_blueprint_sections" ADD CONSTRAINT "test_blueprint_sections_blueprintId_fkey" FOREIGN KEY ("blueprintId") REFERENCES "test_blueprints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_blueprint_topic_rules" ADD CONSTRAINT "test_blueprint_topic_rules_blueprintId_fkey" FOREIGN KEY ("blueprintId") REFERENCES "test_blueprints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_blueprint_topic_rules" ADD CONSTRAINT "test_blueprint_topic_rules_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_session_items" ADD CONSTRAINT "test_session_items_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "test_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_attempts" ADD CONSTRAINT "test_attempts_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "test_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_responses" ADD CONSTRAINT "question_responses_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "test_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempt_snapshots" ADD CONSTRAINT "attempt_snapshots_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "test_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_attempt_events" ADD CONSTRAINT "test_attempt_events_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "test_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_attempt_events" ADD CONSTRAINT "test_attempt_events_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "test_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_concept_mastery" ADD CONSTRAINT "user_concept_mastery_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_daily_stats" ADD CONSTRAINT "user_daily_stats_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_performance_snapshots" ADD CONSTRAINT "user_performance_snapshots_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendation_results" ADD CONSTRAINT "recommendation_results_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "recommendation_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_plan_items" ADD CONSTRAINT "learning_plan_items_planId_fkey" FOREIGN KEY ("planId") REFERENCES "learning_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_models" ADD CONSTRAINT "ai_models_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "ai_providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generation_requests" ADD CONSTRAINT "ai_generation_requests_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "ai_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generation_outputs" ADD CONSTRAINT "ai_generation_outputs_generationRequestId_fkey" FOREIGN KEY ("generationRequestId") REFERENCES "ai_generation_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generation_validations" ADD CONSTRAINT "ai_generation_validations_generationRequestId_fkey" FOREIGN KEY ("generationRequestId") REFERENCES "ai_generation_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_guardrail_decisions" ADD CONSTRAINT "ai_guardrail_decisions_generationRequestId_fkey" FOREIGN KEY ("generationRequestId") REFERENCES "ai_generation_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_cost_logs" ADD CONSTRAINT "ai_cost_logs_generationRequestId_fkey" FOREIGN KEY ("generationRequestId") REFERENCES "ai_generation_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ebook_chapters" ADD CONSTRAINT "ebook_chapters_ebookId_fkey" FOREIGN KEY ("ebookId") REFERENCES "ebooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ebook_highlights" ADD CONSTRAINT "ebook_highlights_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ebook_highlights" ADD CONSTRAINT "ebook_highlights_ebookId_fkey" FOREIGN KEY ("ebookId") REFERENCES "ebooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ebook_highlights" ADD CONSTRAINT "ebook_highlights_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "ebook_chapters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ebook_reading_progress" ADD CONSTRAINT "ebook_reading_progress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ebook_reading_progress" ADD CONSTRAINT "ebook_reading_progress_ebookId_fkey" FOREIGN KEY ("ebookId") REFERENCES "ebooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ebook_reading_progress" ADD CONSTRAINT "ebook_reading_progress_lastChapterId_fkey" FOREIGN KEY ("lastChapterId") REFERENCES "ebook_chapters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "carts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_usages" ADD CONSTRAINT "coupon_usages_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "coupons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "subscription_tiers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contests" ADD CONSTRAINT "contests_testId_fkey" FOREIGN KEY ("testId") REFERENCES "tests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contest_participants" ADD CONSTRAINT "contest_participants_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "contests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contest_participants" ADD CONSTRAINT "contest_participants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contest_proctor_events" ADD CONSTRAINT "contest_proctor_events_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "contests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contest_proctor_events" ADD CONSTRAINT "contest_proctor_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SubjectToUserExamPreference" ADD CONSTRAINT "_SubjectToUserExamPreference_A_fkey" FOREIGN KEY ("A") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SubjectToUserExamPreference" ADD CONSTRAINT "_SubjectToUserExamPreference_B_fkey" FOREIGN KEY ("B") REFERENCES "user_exam_preferences"("id") ON DELETE CASCADE ON UPDATE CASCADE;
