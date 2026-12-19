import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useInfiniteQuery } from '@tanstack/react-query'
import { fetchApi } from '../utils/api'

interface CoursePage {
  data: { id: string; title: string; description: string; examName: string; difficulty: string }[]
  meta: { page: number; hasNext: boolean }
}

export function PracticeCourses({ search, examId }: { search: string; examId?: string }) {
  const [term, setTerm] = useState(search.trim())
  const [all, setAll] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const focus = all ? undefined : examId
  const courses = useInfiniteQuery({
    queryKey: ['practice-courses', focus, term],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams({ page: String(pageParam), limit: '12' })
      if (focus) query.set('examId', focus)
      if (term) query.set('search', term)
      return fetchApi<CoursePage>(`/courses?${query}`, { signal, bypassCache: true })
    },
    getNextPageParam: last => (last.meta?.hasNext ? last.meta.page + 1 : undefined),
    staleTime: 60000,
    retry: false,
  })
  const rows = courses.data?.pages.flatMap(page => page.data) ?? []
  return (
    <div className="space-y-4">
      {examId && (
        <button
          type="button"
          className="min-h-11 text-sm font-bold text-indigo-700 dark:text-indigo-300"
          onClick={() => setAll(value => !value)}
        >
          {all ? 'Use my study focus' : 'Browse all courses'}
        </button>
      )}
      {courses.isLoading && <p role="status">Loading courses…</p>}
      {courses.isError && (
        <p role="alert">
          Courses could not load.{' '}
          <button className="min-h-11 underline" onClick={() => void courses.refetch()}>
            Retry
          </button>
        </p>
      )}
      {!courses.isLoading && !courses.isError && !rows.length && (
        <p>No matching courses. Try another topic or study focus.</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {rows.map(course => (
          <article
            key={course.id}
            className="flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 [overflow-wrap:anywhere]"
          >
            <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              {course.examName} · {course.difficulty}
            </p>
            <h2 className="text-xl font-bold">{course.title}</h2>
            <p className="flex-1 text-sm leading-6 text-slate-600 dark:text-slate-300">
              {course.description}
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                className="inline-flex min-h-11 items-center rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white"
                to={`/course/${encodeURIComponent(course.id)}`}
              >
                View course
              </Link>
              <Link
                className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo-700 dark:text-indigo-300"
                to={`/tests-a/${encodeURIComponent(course.id)}`}
              >
                Tests A+ →
              </Link>
            </div>
          </article>
        ))}
      </div>
      {courses.hasNextPage && (
        <button
          type="button"
          className="min-h-11 font-semibold"
          disabled={courses.isFetchingNextPage}
          onClick={() => void courses.fetchNextPage()}
        >
          {courses.isFetchingNextPage ? 'Loading…' : 'More courses'}
        </button>
      )}
    </div>
  )
}
