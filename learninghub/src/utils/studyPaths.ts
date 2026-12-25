import { fetchApi } from './api'
import type { ActiveExamInfo } from '../types/learningContext'

export const studyPathsQuery = {
  queryKey: ['study-paths'],
  queryFn: async () =>
    (await fetchApi<{ data: ActiveExamInfo[] }>('/study/paths', { bypassCache: true })).data,
  staleTime: 300000,
  retry: false,
}
export function hasComputingContent(exam: ActiveExamInfo | null) {
  return !exam || ['bca', 'gate-cse', 'dsa-software-engineering'].includes(exam.slug)
}
const codingTools = new Set([
  '/problems',
  '/arena',
  '/interview',
  '/contest',
  '/peer-review',
  '/career',
  '/resume',
])
export function showStudyTool(route: string, exam: ActiveExamInfo | null) {
  return !codingTools.has(route) || hasComputingContent(exam)
}
