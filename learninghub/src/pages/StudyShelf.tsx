import { lazy, Suspense, useMemo, useState, useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  type InfiniteData,
  useQuery,
  useInfiniteQuery,
  useQueryClient,
  useMutation,
} from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Bookmark,
  CalendarPlus,
  BookOpen,
  ExternalLink,
  RefreshCw,
  Search,
} from 'lucide-react'
import { downloadICSFile, indiaDay } from '../utils/calendarExport'
import { StudyLoading } from '../components/StudyLoading'
import { useDebounce } from '../hooks/useDebounce'
import StudyFocus from '../components/StudyFocus'
import { useStore } from '../stores/useStore'
import { useLearningContextStore } from '../stores/useLearningContextStore'
import { fetchApi } from '../utils/api'
import { hasComputingContent } from '../utils/studyPaths'
import type { EbookMetadata } from '../types/ebook'

const CourseDirectory = lazy(() => import('../components/CourseDirectory'))

interface Item {
  id: string
  title: string
  summary: string
  detail: string
  takeaway?: string | null
  practiceId?: string | null
  source?: string | null
  url?: string | null
  eventAt?: string | null
  publishedAt?: string
  exam: { name: string; slug: string }
  saved: boolean
  interested: boolean
}
interface Feed {
  data: Item[]
  meta: { next: string | null }
}
const panel =
  'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900'
const action =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700'
const link =
  'inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-indigo-700 hover:underline dark:text-indigo-300'
const secondary = 'text-sm leading-6 text-slate-600 dark:text-slate-300'

function LessonNotes({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const userId = useStore(s => s.auth.user?.id)
  const path = `/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}`
  const key = ['lesson-state', userId, path]
  const client = useQueryClient()
  const [draft, setDraft] = useState<string>()
  const state = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const options = { bypassCache: true, signal }
      const { data } = await fetchApi<{ data: { notes: string; completed?: boolean } }>(
        `${path}/notes`,
        options
      )
      // Older API deployments return only notes. Keep reading progress during rollout.
      const completed =
        data.completed ??
        (await fetchApi<{ data: { completed: boolean } }>(`${path}/progress`, options)).data
          .completed
      return { notes: data.notes, completed }
    },
    retry: false,
    gcTime: 0,
  })
  const save = useMutation({
    mutationFn: async (change: { notes: string } | { completed: boolean }) => {
      if ('notes' in change) {
        await fetchApi(`${path}/notes`, { method: 'PUT', body: JSON.stringify(change) })
      } else {
        await fetchApi(`${path}/progress`, {
          method: 'PUT',
          body: JSON.stringify({ progress: change.completed ? 100 : 0 }),
        })
      }
      return change
    },
    onSuccess: change => {
      if (useStore.getState().auth.user?.id !== userId) return
      client.setQueryData<typeof state.data>(key, previous =>
        previous ? { ...previous, ...change } : previous
      )
      if ('notes' in change) setDraft(undefined)
      else void client.invalidateQueries({ queryKey: ['study-today', userId] })
    },
  })
  if (state.isLoading)
    return (
      <p role="status" className={secondary}>
        Loading notes…
      </p>
    )
  if (!state.data)
    return (
      <button type="button" className={link} onClick={() => void state.refetch()}>
        Could not load your notes. Try again
      </button>
    )
  const value = draft ?? state.data.notes
  return (
    <section className="my-6 space-y-3 border-t border-slate-200 pt-5 dark:border-slate-700">
      <label className="block text-sm font-semibold">
        My private notes
        <textarea
          className="mt-2 block w-full resize-y rounded-xl border border-slate-300 bg-white p-3 text-base font-normal text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
          rows={4}
          maxLength={10000}
          value={value}
          disabled={save.isPending}
          onChange={event => {
            save.reset()
            setDraft(event.target.value)
          }}
        />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          className={`${action} disabled:opacity-60`}
          disabled={value === state.data.notes || save.isPending}
          onClick={() => save.mutate({ notes: value })}
        >
          Save notes
        </button>
        <button
          type="button"
          className={link}
          disabled={save.isPending}
          aria-pressed={state.data.completed}
          onClick={() => save.mutate({ completed: !state.data.completed })}
        >
          {state.data.completed ? 'Mark as unread' : 'Mark as read'}
        </button>
        <span role="status" className={secondary}>
          {save.isPending
            ? 'Saving…'
            : save.isError
              ? 'Could not save. Try again.'
              : save.isSuccess
                ? 'Saved'
                : ''}
        </span>
      </div>
    </section>
  )
}

function SaveButton({ item, interest = false }: { item: Item; interest?: boolean }) {
  const client = useQueryClient()
  const userId = useStore(s => s.auth.user?.id)
  const selected = interest ? item.interested : item.saved
  const toggle = useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: () =>
      fetchApi(`/study/${interest ? 'interest' : 'saved'}/${encodeURIComponent(item.id)}`, {
        method: selected ? 'DELETE' : 'PUT',
      }),
    onSuccess: async () => {
      if (useStore.getState().auth.user?.id !== userId) return
      const key = ['study-items', userId]
      // Patch the matching item only after the server confirms it. Refetching
      // every loaded cursor page on each bookmark can be very slow on mobile.
      for (const [queryKey] of client.getQueriesData({ queryKey: key })) {
        const remove = !interest && selected && queryKey[5] === true
        client.setQueryData<InfiniteData<Feed>>(
          queryKey,
          old =>
            old && {
              ...old,
              pages: old.pages.map(page => ({
                ...page,
                data: remove
                  ? page.data.filter(row => row.id !== item.id)
                  : page.data.map(row =>
                      row.id === item.id
                        ? { ...row, [interest ? 'interested' : 'saved']: !selected }
                        : row
                    ),
              })),
            }
        )
      }
      // Saved feeds can gain rows. Refresh those on the next visit.
      if (!interest)
        void client.invalidateQueries({
          queryKey: key,
          predicate: q => q.queryKey[5] === true,
          refetchType: 'none',
        })
      if (!item.source) void client.invalidateQueries({ queryKey: ['study-today', userId] })
    },
  })
  const label = interest
    ? selected
      ? 'Withdraw interest'
      : 'I’m interested'
    : selected
      ? 'Saved'
      : 'Save'
  return (
    <div>
      <button
        className={`${link} disabled:opacity-60`}
        aria-pressed={selected}
        disabled={toggle.isPending}
        onClick={() => toggle.mutate()}
      >
        {!interest && (
          <Bookmark size={17} fill={selected ? 'currentColor' : 'none'} aria-hidden="true" />
        )}
        {toggle.isPending ? 'Saving…' : label}
      </button>
      {toggle.isError && (
        <p role="alert" className="text-sm text-rose-600">
          Could not save. Try again.
        </p>
      )}
    </div>
  )
}

const noticeDate = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
})
function NoticeDate({ item }: { item: Item }) {
  const day = item.eventAt && indiaDay(item.eventAt)
  if (!day || !item.eventAt) return null
  const today = indiaDay(new Date())!
  return (
    <div className="my-2 flex flex-wrap items-center justify-between gap-x-2 rounded-xl bg-indigo-50 px-3 py-1 text-sm text-indigo-800 dark:text-indigo-100 dark:bg-indigo-950">
      <time dateTime={item.eventAt} className="font-semibold py-1">
        {day === today ? 'Today' : day < today ? 'Past date' : 'Event'} ·{' '}
        {noticeDate.format(new Date(item.eventAt))}
      </time>
      {day >= today && (
        <button
          className={link}
          onClick={() =>
            downloadICSFile('study-date.ics', {
              startDate: item.eventAt!,
              allDayIndia: true,
              title: item.title,
              description: item.summary,
              url: item.url?.startsWith('https://') ? item.url : undefined,
            })
          }
        >
          <CalendarPlus size={16} aria-hidden="true" /> Add to calendar
        </button>
      )}
    </div>
  )
}

function StudyCard({
  item,
  open,
  revision,
  search,
  href,
}: {
  item: Item
  open: boolean
  revision: boolean
  search: boolean
  href: string
}) {
  const [revealed, reveal] = useState(false)
  const userId = useStore(s => s.auth.user?.id)
  const external = item.url?.startsWith('https://')
  const lesson = !item.source
  const expanded = open || (revision && revealed)
  return (
    <article
      className={`${panel} flex min-w-0 flex-col [overflow-wrap:anywhere] p-4 sm:p-6 motion-safe:transition-shadow hover:shadow-md`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-teal-800 dark:text-teal-300">
          {lesson ? (
            <BookOpen size={18} className="shrink-0" />
          ) : (
            <BellRing size={18} className="shrink-0" />
          )}
          {item.exam.name}
          {item.source && ` · ${item.source}`}
        </div>
        <SaveButton item={item} />
      </div>
      {!lesson && item.publishedAt && indiaDay(item.publishedAt) && (
        <time
          dateTime={item.publishedAt}
          className="mb-1 text-xs text-slate-500 dark:text-slate-400"
        >
          Posted {noticeDate.format(new Date(item.publishedAt))}
        </time>
      )}
      {!lesson && <NoticeDate item={item} />}
      <h2 className="mb-2 mt-2 text-xl font-bold tracking-tight sm:text-2xl">{item.title}</h2>
      {(!revision || expanded) && <p className={secondary}>{item.summary}</p>}
      {expanded && <p className="mt-4 leading-7">{item.detail}</p>}
      {item.takeaway && (expanded || (search && !revision)) && (
        <p className="mt-4 rounded-xl border-l-4 border-teal-500 bg-teal-50 p-4 text-sm leading-6 text-teal-950 dark:bg-teal-950 dark:text-teal-100">
          <strong className="block">Remember</strong>
          {item.takeaway}
        </p>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 pt-5">
        {revision ? (
          <button className={action} aria-expanded={revealed} onClick={() => reveal(!revealed)}>
            {revealed ? 'Hide answer' : 'Reveal answer'}
          </button>
        ) : (
          !open && (
            <Link className={lesson ? action : link} to={href}>
              {lesson ? 'Read lesson' : 'Details'}
              <ArrowRight size={16} />
            </Link>
          )
        )}
        {item.practiceId && (!revision || revealed) && (
          <Link
            className={open ? action : link}
            to={`/tests-a/${encodeURIComponent(item.practiceId)}`}
          >
            Start practice
            <ArrowRight size={16} />
          </Link>
        )}
        {external && item.url && (
          <a className={action} href={item.url} rel="noopener noreferrer" target="_blank">
            Official source
            <ExternalLink size={16} />
          </a>
        )}
        {item.url?.startsWith('/library?lesson=') && (
          <Link className={action} to={item.url}>
            Read lesson
            <ArrowRight size={16} />
          </Link>
        )}
      </div>
      {open && lesson && item.practiceId && (
        <LessonNotes
          key={JSON.stringify([userId, item.id, item.practiceId])}
          courseId={item.practiceId}
          lessonId={item.id}
        />
      )}
      {open && lesson && (
        <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-700">
          <p className={secondary}>
            Would you consider a paid course on this topic? This records your interest only. There
            is no charge.
          </p>
          <SaveButton item={item} interest />
        </div>
      )}
    </article>
  )
}

export default function StudyShelf({ updates = false }: { updates?: boolean }) {
  const exam = useLearningContextStore(s => s.activeExam)
  const userId = useStore(s => s.auth.user?.id)
  const [params, setParams] = useSearchParams()
  const { id } = useParams()
  const detail = updates ? id : params.get('lesson')
  const base = updates ? '/updates' : '/library'
  const tabs = updates
    ? ['All', 'Official sources', 'LearningHub', 'Saved']
    : ['Lessons', 'Courses', 'Revision', 'Saved', ...(hasComputingContent(exam) ? ['Ebooks'] : [])]
  const view = params.get('view') ?? (params.get('tab') === 'ebooks' ? 'Ebooks' : null)
  const tab = tabs.find(t => t === view) ?? tabs[0]
  const courses = !detail && tab === 'Courses'
  const source =
    !detail && updates && tab === 'Official sources'
      ? 'official'
      : !detail && updates && tab === 'LearningHub'
        ? 'internal'
        : ''
  const books = !detail && tab === 'Ebooks'
  const search = (params.get('q') ?? params.get('search') ?? '').slice(0, 150)
  function change(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (key === 'q') next.delete('search')
    if (key === 'view') next.delete('tab')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const rawWhen = params.get('when')
  const when = updates && !detail && (rawWhen === 'upcoming' || rawWhen === 'recent') ? rawWhen : ''
  const normalized = updates && !detail ? search.trim().replace(/\s+/g, ' ') : ''
  const delayed = useDebounce(normalized, 240)
  const [remote, setRemote] = useState(false)
  const queryText = remote && normalized ? delayed : ''
  const feed = useInfiniteQuery({
    queryKey: [
      'study-items',
      userId,
      base,
      exam?.id,
      detail,
      tab === 'Saved',
      source,
      when,
      queryText,
    ],
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams()
      // An explicit lesson link is a one-off visit. Keep the saved path for the list.
      if (exam && !detail) query.set('examId', exam.id)
      if (detail) query.set('id', detail)
      else if (tab === 'Saved') query.set('saved', 'true')
      if (source) query.set('source', source)
      if (when) query.set('when', when)
      if (queryText) query.set('q', queryText)
      if (pageParam) query.set('cursor', pageParam)
      return fetchApi<Feed>(`${updates ? '/updates' : '/study/lessons'}?${query}`, {
        bypassCache: true,
        signal,
      })
    },
    initialPageParam: '',
    getNextPageParam: last => last.meta?.next || undefined,
    enabled: !books && !courses && Boolean(userId),
    staleTime: 60000,
    retry: false,
  })
  // A small feed can be searched entirely on device. A longer one must
  // include notices that are not yet in the browser.
  const multiPage = updates && !detail && Boolean(feed.data?.pages[0]?.meta?.next)
  useEffect(() => {
    if (!normalized || !updates || detail) setRemote(false)
    else if (multiPage) setRemote(true)
  }, [multiPage, normalized, updates, detail])
  const searching = Boolean(
    normalized && ((remote && delayed !== normalized) || (!remote && multiPage))
  )
  const ebooks = useQuery({
    queryKey: ['study-books', userId],
    queryFn: async ({ signal }) =>
      (await fetchApi<{ data: EbookMetadata[] }>('/ebooks', { signal, bypassCache: true })).data,
    enabled: books && Boolean(userId),
    staleTime: 300000,
    retry: false,
  })
  const items = useMemo(() => {
    // An update can move a record across cursor pages. MiniSearch requires unique IDs.
    const byId = new Map<string, Item>()
    for (const page of feed.data?.pages ?? []) {
      for (const item of page.data) byId.set(item.id, item)
    }
    const rows = Array.from(byId.values())
    if (detail) return rows
    if (tab === 'Official sources') return rows.filter(item => item.url?.startsWith('https://'))
    if (tab === 'LearningHub') return rows.filter(item => item.source === 'LearningHub')
    return rows
  }, [feed.data, tab, detail])
  const needIndex = Boolean(
    search.trim() && !detail && !books && !courses && !queryText && items.length
  )
  // A literal search remains available while the fuzzy search module loads.
  const { data: searchModule } = useQuery({
    queryKey: ['shelf-search-engine'],
    queryFn: () => import('minisearch'),
    enabled: needIndex,
    staleTime: Infinity,
    retry: false,
  })
  const index = useMemo(() => {
    if (!needIndex || !searchModule) return null
    const engine = new searchModule.default({
      fields: ['title', 'subject', 'summary', 'detail', 'takeaway', 'source'],
      searchOptions: {
        boost: { title: 4, subject: 3, summary: 2 },
        prefix: true,
        fuzzy: term => (term.length > 4 ? 0.2 : false),
      },
    })
    engine.addAll(items.map(item => ({ ...item, subject: item.exam.name })))
    return engine
  }, [items, needIndex, searchModule])
  const results = useMemo(() => {
    if (!needIndex) return items
    if (!index) {
      const terms = search.trim().toLowerCase().split(/\s+/)
      return items.filter(item => {
        const text = [
          item.title,
          item.exam.name,
          item.exam.slug,
          item.source,
          item.summary,
          item.detail,
          item.takeaway,
        ]
          .join(' ')
          .toLowerCase()
        return terms.every(term => text.includes(term))
      })
    }
    const words = search.trim().replace(/\b(how|what|is|are|the|a|an|of|in|do|i|for|many)\b/gi, ' ')
    const byId = new Map(items.map(item => [item.id, item]))
    return index
      .search(words.trim() || search)
      .map(hit => byId.get(hit.id))
      .filter((row): row is Item => Boolean(row))
  }, [search, items, index, needIndex])
  const matches = (ebooks.data ?? []).filter(book =>
    `${book.title} ${book.author} ${book.category}`
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  )
  const query = books ? ebooks : feed
  const back = new URLSearchParams(params)
  back.delete('lesson')
  const returnUrl = base + (back.size ? `?${back}` : '')
  const HomeIcon = updates ? BellRing : BookOpen
  return (
    <section className="mx-auto w-full max-w-5xl pb-8 pt-1 text-slate-950 dark:text-slate-100 sm:px-7 sm:pt-8">
      <header className="mb-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="hidden rounded-2xl bg-indigo-600 p-3 text-white sm:block">
            <HomeIcon size={26} />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              {updates ? 'Student Updates' : courses ? 'Courses' : 'My Library'}
            </h1>
            <p className={secondary}>
              {updates
                ? 'Check the original source before you apply.'
                : courses
                  ? 'Choose a practice set by subject, level or time.'
                  : 'Read a lesson, review it, then try a practice test.'}
            </p>
          </div>
        </div>
        {updates && (
          <button
            className={`${link} shrink-0 px-3`}
            aria-label="Refresh updates"
            disabled={feed.isFetching}
            onClick={() => void feed.refetch()}
          >
            <RefreshCw size={18} className={feed.isFetching ? 'motion-safe:animate-spin' : ''} />
          </button>
        )}
      </header>
      <StudyFocus
        onChange={() => setParams(courses ? { view: 'Courses' } : {}, { replace: true })}
      />
      {detail ? (
        <Link className={`${link} mb-3`} to={returnUrl}>
          <ArrowLeft size={16} />
          Back to {updates ? 'updates' : 'library'}
        </Link>
      ) : (
        <>
          <div
            className="mb-4 grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1 dark:bg-slate-900 dark:border-slate-700 sm:flex sm:flex-wrap"
            role="group"
            aria-label={updates ? 'Update filters' : 'Library filters'}
          >
            {tabs.map(name => (
              <button
                key={name}
                aria-pressed={tab === name}
                className={`min-h-11 rounded-xl px-1 text-sm sm:px-3 font-semibold sm:flex-1 transition-colors motion-safe:active:scale-[.98] ${tabs.length % 2 && name === tabs[tabs.length - 1] ? 'col-span-2' : ''} ${
                  tab === name
                    ? 'bg-indigo-600 text-white'
                    : 'hover:bg-indigo-50 dark:hover:bg-indigo-950'
                }`}
                onClick={() => change('view', name)}
              >
                {name}
              </button>
            ))}
          </div>
          {updates && (
            <div className="mb-3 flex items-center justify-between gap-2 text-sm">
              <label className="min-w-0 flex-1">
                <select
                  aria-label="Update dates"
                  value={when}
                  onChange={e => change('when', e.target.value)}
                  className="w-full min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-semibold dark:bg-slate-900 dark:border-slate-700"
                >
                  <option value="">All dates</option>
                  <option value="recent">Posted in the last 7 days</option>
                  <option value="upcoming">Upcoming dates · nearest first</option>
                </select>
              </label>
              {(when || tab !== 'All' || search) && (
                <Link className={link} replace to={base}>
                  Reset
                </Link>
              )}
            </div>
          )}
          <label
            className={`${
              panel
            } mb-4 flex items-center gap-3 px-4 focus-within:ring-2 focus-within:ring-indigo-500`}
          >
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search resources"
              placeholder={
                updates
                  ? 'Search updates'
                  : courses
                    ? 'Find a course or exam'
                    : books
                      ? 'Search ebooks'
                      : 'Find a topic or lesson'
              }
              maxLength={150}
              value={search}
              onChange={e => change('q', e.target.value)}
              className="min-h-12 w-full min-w-0 bg-transparent outline-none"
            />
          </label>
        </>
      )}
      {courses ? (
        <Suspense fallback={<p role="status">Loading courses…</p>}>
          <CourseDirectory key={exam?.id} examId={exam?.id} search={search} returnTo={returnUrl} />
        </Suspense>
      ) : searching ? (
        <p role="status" className="py-5">
          Searching all notices…
        </p>
      ) : query.isLoading || (query.isPaused && !query.data) ? (
        <StudyLoading
          paused={query.isPaused}
          label={updates ? 'Loading updates…' : books ? 'Opening ebooks…' : 'Loading lessons…'}
        />
      ) : query.isError && !query.data ? (
        <div role="alert" className={`${panel} p-6`}>
          Could not load this page.{' '}
          <button className={link} onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <>
          {query.isError && (
            <p role="alert">
              Could not refresh.{' '}
              <button className={link} onClick={() => void query.refetch()}>
                Retry
              </button>
            </p>
          )}
          {!(books ? matches : results).length ? (
            <div className={`${panel} p-6`}>
              <h2 className="font-bold">
                {detail
                  ? 'Unavailable for this study focus'
                  : search
                    ? 'No matches'
                    : when === 'upcoming'
                      ? 'No upcoming dates in this view'
                      : when === 'recent'
                        ? 'No new notices in the last 7 days'
                        : tab === 'Saved'
                          ? 'Nothing saved yet'
                          : 'No resources in this view yet'}
              </h2>
              <p className={secondary}>
                {tab === 'Saved' && !search && !detail
                  ? 'Use Save to keep a resource here.'
                  : when === 'upcoming'
                    ? 'Check all dates for notices without a scheduled date.'
                    : 'Try another view or switch your study focus.'}
              </p>
              <Link className={link} to={base}>
                Show {updates ? 'updates' : 'lessons'}
              </Link>
            </div>
          ) : (
            <div
              className={`grid gap-4 ${
                !detail && (books ? matches : results).length > 1 ? 'md:grid-cols-2' : ''
              }`}
            >
              {books
                ? matches.map(book => (
                    <article
                      key={book.id}
                      className={`${panel} p-5 min-w-0 [overflow-wrap:anywhere]`}
                    >
                      <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-teal-800 dark:text-teal-300">
                        <BookOpen size={16} />
                        {book.category}
                      </p>
                      <h2 className="text-xl font-bold">{book.title}</h2>
                      <p className={secondary}>
                        {book.author} · {book.totalChapters} chapters
                      </p>
                      <Link className={link} to={`/ebook/${encodeURIComponent(book.id)}`}>
                        Open ebook
                        <ArrowRight size={16} />
                      </Link>
                    </article>
                  ))
                : results.map(item => (
                    <StudyCard
                      key={`${userId}-${item.id}-${tab}`}
                      item={item}
                      open={Boolean(detail)}
                      revision={!detail && tab === 'Revision'}
                      search={Boolean(search.trim())}
                      href={
                        updates
                          ? `${base}/${encodeURIComponent(item.id)}?${params}`
                          : `${base}?${new URLSearchParams([...params, ['lesson', item.id]])}`
                      }
                    />
                  ))}
            </div>
          )}
          {!books && feed.hasNextPage && (
            <button
              className={link}
              disabled={feed.isFetching}
              onClick={() => void feed.fetchNextPage()}
            >
              Load more {search && 'and search'}
            </button>
          )}
        </>
      )}
    </section>
  )
}
