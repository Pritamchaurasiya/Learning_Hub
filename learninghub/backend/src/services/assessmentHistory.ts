import { Prisma } from '@prisma/client'
import { MANUAL_REVIEW, PENDING_GRADE } from './assessmentPolicy'
import { recentTopics } from './assessmentProgress'
import { AppError } from '../middleware/errorHandler'

const filters = ['ALL', 'PASSED', 'FAILED', 'WAITING'] as const
type Filter = (typeof filters)[number]

export function parseHistoryPage(query: Record<string, unknown>) {
  const { pageSize, after, view = 'ALL', revision } = query
  if (
    typeof pageSize !== 'string' ||
    !/^(?:[1-9]|[1-4]\d|50)$/.test(pageSize) ||
    !filters.some(filter => filter === view) ||
    (after !== undefined && (typeof after !== 'string' || !after.trim() || after.length > 128)) ||
    (revision !== undefined && (typeof revision !== 'string' || revision.length > 160))
  )
    throw new AppError('Invalid history page', 400)
  return { size: Number(pageSize), after, view: view as Filter, revision }
}

type Page = ReturnType<typeof parseHistoryPage>
type Trend = { id: string; percentage: number; passed: boolean; submitted_at: string }
type Overview = {
  total: number
  graded: number
  passed: number
  waiting: number
  pending: number
  average: number | null
  best: number | null
  revision: string
  recent: Trend[]
  trend: Trend[]
}

// The summary and topic sample are account-wide. A filter changes only the list
// and the score trend. A provisional pass is never a final pass or a failure.
export async function historyPage(tx: Prisma.TransactionClient, userId: string, page: Page) {
  const { after, size, view } = page
  const anchor = after
    ? await tx.testResult.findFirst({
        where: { id: after, userId },
        select: { startedAt: true },
      })
    : null
  if (after && !anchor)
    throw new AppError('History page unavailable. Return to the latest attempts.', 400)
  const boundary = anchor
    ? Prisma.sql`AND (r."startedAt", r.id) < (${anchor.startedAt}, ${after})`
    : Prisma.empty
  const outcome =
    view === 'PASSED' || view === 'FAILED'
      ? Prisma.sql`AND passed = ${view === 'PASSED'}`
      : Prisma.empty
  const resolved = Prisma.sql`r.status IN ('COMPLETED','TIMEOUT') AND r."completedAt" IS NOT NULL`
  const waiting = Prisma.sql`
    SELECT a."testResultId" AS id, bool_or(a."aiFeedback"=${PENDING_GRADE}) AS automatic,
           max(a."updatedAt") AS changed
      FROM test_attempt_answers a JOIN test_results r ON r.id=a."testResultId"
     WHERE r."userId"=${userId} AND ${resolved} AND a."isCorrect" IS NULL
       AND a."aiFeedback" IN (${PENDING_GRADE},${MANUAL_REVIEW})
     GROUP BY a."testResultId"`
  const [summary] = await tx.$queryRaw<Overview[]>`
    WITH waiting AS (${waiting}), facts AS (
      SELECT r.id, r.passed, r.percentage, r."completedAt", w.automatic,
        greatest(r."updatedAt",w.changed) AS changed,
        (${resolved} AND w.id IS NULL) AS final
      FROM test_results r LEFT JOIN waiting w ON w.id=r.id WHERE r."userId"=${userId}
    ), stats AS (
      SELECT count(*)::int AS total,
        (count(*) FILTER(WHERE final))::int AS graded,
        (count(*) FILTER(WHERE final AND passed))::int AS passed,
        count(automatic)::int AS waiting,
        (count(*) FILTER(WHERE automatic))::int AS pending,
        round((avg(percentage) FILTER (WHERE final))::numeric)::int AS average,
        (max(percentage) FILTER (WHERE final))::float8 AS best,
        concat_ws('-',count(*),extract(epoch from max(changed)),count(automatic),
          count(*) FILTER(WHERE automatic),count(*) FILTER(WHERE final)) AS revision
      FROM facts
    ), recent AS (
      SELECT id,percentage,passed,"completedAt" AT TIME ZONE 'UTC' AS submitted_at
        FROM facts WHERE final ORDER BY "completedAt" DESC,id DESC LIMIT 30
    ), trend AS (
      SELECT id,percentage,passed,"completedAt" AT TIME ZONE 'UTC' AS submitted_at
        FROM facts WHERE final ${outcome} ORDER BY "completedAt" DESC,id DESC LIMIT 30
    ), check_poll AS (
      SELECT stats.*,pending>0 AND revision=${page.revision ?? ''} AS unchanged FROM stats
    )
    SELECT total,graded,passed,waiting,pending,average,best,revision,
      CASE WHEN unchanged THEN '[]'::jsonb ELSE
        coalesce((SELECT jsonb_agg(recent ORDER BY submitted_at DESC,id DESC) FROM recent),'[]') END AS recent,
      CASE WHEN unchanged OR ${view === 'ALL' || view === 'WAITING'} THEN '[]'::jsonb ELSE
        coalesce((SELECT jsonb_agg(trend ORDER BY submitted_at,id) FROM trend),'[]') END AS trend
    FROM check_poll`
  // The caller only sends a previous revision for the same account, view and
  // boundary. A revision is never a substitute for the ownership check above.
  if (page.revision && summary.pending && page.revision === summary.revision)
    return { unchanged: true } as const

  const unresolved = Prisma.sql`EXISTS (SELECT 1 FROM test_attempt_answers a
      WHERE a."testResultId"=r.id AND a."isCorrect" IS NULL AND a."aiFeedback" IN (${PENDING_GRADE},${MANUAL_REVIEW}))`
  const membership =
    view === 'ALL'
      ? Prisma.empty
      : view === 'WAITING'
        ? Prisma.sql`AND ${resolved} AND ${unresolved}`
        : Prisma.sql`AND ${resolved} ${outcome} AND NOT ${unresolved}`
  // Seek on idx_result_user_recent. The id tie-breaker handles simultaneous
  // starts, and inserts at the head cannot shift an older page's boundary.
  const ids = await tx.$queryRaw<{ id: string }[]>`
    SELECT r.id FROM test_results r WHERE r."userId"=${userId} ${boundary} ${membership}
    ORDER BY r."startedAt" DESC,r.id DESC LIMIT ${size + 1}`
  const next = ids.length > size ? ids[size - 1].id : null
  const { recent, trend, ...stats } = summary
  const topics = await recentTopics(
    tx,
    userId,
    recent.map(row => row.id)
  )
  return {
    unchanged: false,
    ids: ids.slice(0, size).map(row => row.id),
    topics,
    page: { ...stats, next, trend: view === 'ALL' ? [...recent].reverse() : trend },
  } as const
}

type AnswerSummary = { id: string; answered: number; grading: 'pending' | 'review' | null }

// Filter by the selected, owner-scoped ids before aggregation. A filtered
// relation count via Prisma can otherwise group every answer in the table.
// One array parameter also handles legacy exports larger than a bind list.
export async function historyAnswerCounts(
  tx: Prisma.TransactionClient,
  attempts: { id: string }[]
) {
  if (!attempts.length) return new Map<string, AnswerSummary>()
  const ids = attempts.map(attempt => attempt.id)
  const rows = await tx.$queryRaw<AnswerSummary[]>`
    SELECT "testResultId" AS id,
      (count(*) FILTER (WHERE cardinality("selectedOptions")>0 OR length(trim("textAnswer"))>0))::int AS answered,
      CASE WHEN bool_or("isCorrect" IS NULL AND "aiFeedback"=${PENDING_GRADE}) THEN 'pending'
           WHEN bool_or("isCorrect" IS NULL AND "aiFeedback"=${MANUAL_REVIEW}) THEN 'review'
      END AS grading
    FROM test_attempt_answers WHERE "testResultId"=ANY(${ids}::text[]) GROUP BY "testResultId"`
  return new Map(rows.map(row => [row.id, row]))
}
