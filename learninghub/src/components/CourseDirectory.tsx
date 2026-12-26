import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useInfiniteQuery } from '@tanstack/react-query'
import { ArrowRight, Clock3 } from 'lucide-react'
import { StudyLoading } from './StudyLoading'
import { useDebounce } from '../hooks/useDebounce'
import { fetchApi } from '../utils/api'

interface Course {
  id: string
  title: string
  description: string
  examName: string
  difficulty: string
  timeLimit: number
}
interface CoursePage {
  data: Course[]
  meta: { page: number; hasNext: boolean; total: number }
}

export default function CourseDirectory({
  examId,
  search,
  returnTo,
}: {
  examId?: string
  search: string
  returnTo: string
}) {
  const [difficulty, setDifficulty] = useState('')
  const [sort, setSort] = useState('relevance')
  const input = search.trim().replace(/\s+/g, ' ')
  const term = useDebounce(input, 240)
  const courses = useInfiniteQuery({
    queryKey: ['course-directory', examId, term, difficulty, sort],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams({ page: String(pageParam), limit: '12', sort })
      if (examId) query.set('examId', examId)
      if (term) query.set('search', term)
      if (difficulty) query.set('difficulty', difficulty)
      return fetchApi<CoursePage>(`/courses?${query}`, { signal, bypassCache: true })
    },
    getNextPageParam: page => (page.meta?.hasNext ? page.meta.page + 1 : undefined),
    staleTime: 60000,
    retry: false,
  })
  const items = useMemo(
    () =>
      Array.from(
        new Map(
          courses.data?.pages.flatMap(page => page.data.map(row => [row.id, row] as const))
        ).values()
      ),
    [courses.data]
  )
  const control =
    'min-h-11 w-full rounded-xl bg-white px-2 text-sm font-medium border border-slate-200 dark:border-slate-700 dark:bg-slate-900'
  return (
    <section aria-label="Courses" className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <select
          className={control}
          aria-label="Course difficulty"
          value={difficulty}
          onChange={e => setDifficulty(e.target.value)}
        >
          <option value="">All levels</option>
          {['Easy', 'Medium', 'Hard', 'Mixed', 'Adaptive'].map(name => (
            <option key={name} value={name.toLowerCase()}>
              {name}
            </option>
          ))}
        </select>
        <select
          className={control}
          aria-label="Sort courses"
          value={sort}
          onChange={e => setSort(e.target.value)}
        >
          <option value="relevance">Newest first</option>
          <option value="name">Title A–Z</option>
          <option value="time-asc">Shortest first</option>
          <option value="time-desc">Longest first</option>
        </select>
      </div>
      {courses.isLoading || (courses.isPaused && !courses.data) || term !== input ? (
        <StudyLoading label="Finding courses…" paused={courses.isPaused} />
      ) : (
        <>
          {courses.isError && (
            <div role="alert">
              Could not load courses.{' '}
              <button
                className="min-h-11 underline"
                onClick={() =>
                  courses.isFetchNextPageError
                    ? void courses.fetchNextPage()
                    : void courses.refetch()
                }
              >
                Retry
              </button>
            </div>
          )}
          {!items.length && !courses.isError && (
            <p role="status">No courses found. Try a different level, search or study focus.</p>
          )}
          {items.length > 0 && (
            <p role="status" className="text-sm text-slate-600 dark:text-slate-300">
              Showing {items.length} of {courses.data?.pages[0].meta?.total ?? items.length}{' '}
              practice sets
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {items.map(course => (
              <Link
                key={course.id}
                to={`/course/${encodeURIComponent(course.id)}`}
                state={{ directory: returnTo }}
                className="group flex flex-col gap-2 min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm motion-safe:transition-transform motion-safe:hover:-translate-y-0.5 hover:border-indigo-500 dark:bg-slate-900 dark:border-slate-700 [overflow-wrap:anywhere]"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-teal-800 dark:text-teal-300">
                  {course.examName}{' '}
                  <span className="rounded-lg bg-teal-50 px-2 py-1 capitalize dark:bg-teal-950">
                    {course.difficulty.toLowerCase()}
                  </span>
                </div>
                <h2 className="text-lg font-bold tracking-tight">{course.title}</h2>
                <p className="line-clamp-3 text-sm leading-6 text-slate-600 dark:text-slate-300">
                  {course.description}
                </p>
                <div className="mt-auto flex flex-wrap justify-between gap-2 pt-2 text-sm font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <Clock3 size={16} />
                    {course.timeLimit ? `${course.timeLimit} min` : 'Self-paced'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300">
                    View course <ArrowRight size={16} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
          {courses.hasNextPage && !courses.isFetchNextPageError && (
            <button
              className={control}
              disabled={courses.isFetching}
              onClick={() => void courses.fetchNextPage()}
            >
              {courses.isFetchingNextPage ? 'Loading…' : 'Load more courses'}
            </button>
          )}
        </>
      )}
    </section>
  )
}
