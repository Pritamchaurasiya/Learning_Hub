/**
 * Pagination utility for API endpoints
 */

export interface PaginationParams {
  page?: number
  limit?: number
}

export interface PaginatedResponse<T> {
  status: string
  data: T[]
  meta: {
    total: number
    page: number
    limit: number
    pages: number
    hasNext: boolean
    hasPrev: boolean
  }
}

import { ParsedQs } from 'qs'

const MAX_PAGE = 100_000
const STRICT_INT_REGEX = /^-?\d+$/

const parseStrictInt = (value: unknown, maxBound: number): number | null => {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!STRICT_INT_REGEX.test(trimmed)) return null
  if (trimmed.startsWith('-')) return 1
  const normalized = trimmed.replace(/^0+/, '') || '0'
  if (normalized.length > 15) return maxBound
  const parsed = Number.parseInt(normalized, 10)
  return Number.isSafeInteger(parsed) ? parsed : maxBound
}

export const getPaginationParams = (
  query: ParsedQs
): { page: number; limit: number; skip: number } => {
  const parsedPage = parseStrictInt(query.page, MAX_PAGE)
  const page = parsedPage !== null ? Math.min(MAX_PAGE, Math.max(1, parsedPage)) : 1

  const parsedLimit = parseStrictInt(query.limit, 100)
  const limit = parsedLimit !== null ? Math.min(100, Math.max(1, parsedLimit)) : 20

  const skip = (page - 1) * limit

  return { page, limit, skip }
}

export const createPaginatedResponse = <T>(
  data: T[],
  total: number,
  page: number,
  limit: number
): PaginatedResponse<T> => {
  const flooredLimit = Number.isFinite(limit) ? Math.floor(limit) : 0
  const safeLimit = flooredLimit >= 1 ? flooredLimit : 20
  const safeTotal = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0
  const flooredPage = Number.isFinite(page) ? Math.floor(page) : 1
  const safePage = flooredPage >= 1 ? flooredPage : 1
  const pages = Math.ceil(safeTotal / safeLimit)

  return {
    status: 'success',
    data,
    meta: {
      total: safeTotal,
      page: safePage,
      limit: safeLimit,
      pages,
      hasNext: safePage < pages,
      hasPrev: safePage > 1 && pages > 0,
    },
  }
}
