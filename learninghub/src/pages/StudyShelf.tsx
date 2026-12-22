import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useInfiniteQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Bookmark,
  BookOpen,
  ExternalLink,
  RefreshCw,
  Search,
} from 'lucide-react'
import MiniSearch from 'minisearch'
import StudyFocus from '../components/StudyFocus'
import { useStore } from '../stores/useStore'
import { useLearningContextStore } from '../stores/useLearningContextStore'
import { fetchApi } from '../utils/api'
import { PracticeCourses } from '../components/PracticeCourses'
import type { EbookMetadata } from '../types/ebook'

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

function LessonNotes({ item }: { item: Item }) {
  const userId = useStore(s => s.auth.user?.id)
  const path = `/courses/${encodeURIComponent(item.practiceId!)}/lessons/${encodeURIComponent(item.id)}`
  const key = ['lesson-state', userId, path]
  const client = useQueryClient()
  const [draft, setDraft] = useState<string>()
  const state = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [notes, reading] = await Promise.all([
        fetchApi<{ data: { notes: string } }>(`${path}/notes`, { bypassCache: true }),
        fetchApi<{ data: { completed: boolean } }>(`${path}/progress`, { bypassCache: true }),
      ])
      return { notes: notes.data.notes, completed: reading.data.completed }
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
      client.setQueryData(key, { ...state.data, ...change })
      if ('notes' in change) setDraft(undefined)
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
    mutationFn: () =>
      fetchApi(`/study/${interest ? 'interest' : 'saved'}/${encodeURIComponent(item.id)}`, {
        method: selected ? 'DELETE' : 'PUT',
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['study-items', userId] }),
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
  const external = item.url?.startsWith('https://')
  const lesson = !item.source
  const expanded = open || (revision && revealed)
  return (
    <article className={`${panel} flex min-w-0 flex-col p-5 sm:p-6`}>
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
      {item.eventAt && (
        <time
          className="mt-2 text-sm font-bold text-indigo-700 dark:text-indigo-300"
          dateTime={item.eventAt}
        >
          {new Date(item.eventAt).toLocaleDateString('en-IN', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'Asia/Kolkata',
          })}
        </time>
      )}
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
        {lesson && (!revision || revealed) && (
          <Link
            className={link}
            to="/ai-tutor"
            state={{
              initialPrompt: `Help me understand ${item.title}. Here is the lesson summary: ${
                item.summary
              } Give me an example, then ask one question.`,
            }}
          >
            Ask AI Tutor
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
      {open && lesson && item.practiceId && <LessonNotes key={item.id} item={item} />}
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
    : ['Lessons', 'Courses', 'Ebooks', 'Revision', 'Saved']
  const requested = (params.get('view') ?? params.get('tab'))?.toLowerCase()
  const tab = tabs.find(t => t.toLowerCase() === requested) ?? tabs[0]
  const courses = !detail && tab === 'Courses'
  const books = !detail && tab === 'Ebooks'
  const search = (params.get('q') ?? params.get('search') ?? '').slice(0, 150)
  function change(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (key === 'view') next.delete('tab')
    if (key === 'q') next.delete('search')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const feed = useInfiniteQuery({
    queryKey: ['study-items', userId, base, exam?.id, detail, tab === 'Saved'],
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams()
      // An explicit lesson link is a one-off visit. Keep the saved path for the list.
      if (exam && !detail) query.set('examId', exam.id)
      if (detail) query.set('id', detail)
      else if (tab === 'Saved') query.set('saved', 'true')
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
  const ebooks = useQuery({
    queryKey: ['study-books', userId],
    queryFn: async ({ signal }) =>
      (await fetchApi<{ data: EbookMetadata[] }>('/ebooks', { signal, bypassCache: true })).data,
    enabled: books && Boolean(userId),
    staleTime: 300000,
    retry: false,
  })
  const readingList = useQuery({
    queryKey: ['reading-list', userId],
    staleTime: 0,
    queryFn: async ({ signal }) =>
      (
        await fetchApi<{ data: { ebookId: string; lastChapterId: string }[] }>(
          '/ebooks/reading-list',
          { signal, bypassCache: true }
        )
      ).data,
    enabled: books && Boolean(userId),
    retry: false,
  })
  const lastRead = new Map(readingList.data?.map(entry => [entry.ebookId, entry.lastChapterId]))
  const items = useMemo(() => {
    const rows = feed.data?.pages.flatMap(page => page.data) ?? []
    if (detail) return rows
    if (tab === 'Official sources') return rows.filter(item => item.url?.startsWith('https://'))
    if (tab === 'LearningHub') return rows.filter(item => item.source === 'LearningHub')
    return rows
  }, [feed.data, tab, detail])
  const index = useMemo(() => {
    const engine = new MiniSearch({
      fields: ['title', 'subject', 'summary', 'detail', 'takeaway', 'source'],
      searchOptions: {
        boost: { title: 4, subject: 3, summary: 2 },
        prefix: true,
        fuzzy: term => (term.length > 4 ? 0.2 : false),
      },
    })
    engine.addAll(items.map(item => ({ ...item, subject: item.exam.name })))
    return engine
  }, [items])
  const results = useMemo(() => {
    if (!search.trim() || detail) return items
    const words = search.trim().replace(/\b(how|what|is|are|the|a|an|of|in|do|i|for|many)\b/gi, ' ')
    const byId = new Map(items.map(item => [item.id, item]))
    return index
      .search(words.trim() || search)
      .map(hit => byId.get(hit.id))
      .filter((row): row is Item => Boolean(row))
  }, [search, items, index, detail])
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
    <section className="mx-auto w-full max-w-5xl px-4 pb-28 pt-5 text-slate-950 dark:text-slate-100 sm:px-7 sm:pt-8">
      <header className="mb-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="hidden rounded-2xl bg-indigo-600 p-3 text-white sm:block">
            <HomeIcon size={26} />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              {updates ? 'Student Updates' : 'My Library'}
            </h1>
            <p className={secondary}>
              {updates
                ? 'Check the original source before you apply.'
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
            <RefreshCw size={18} className={feed.isFetching ? 'animate-spin' : ''} />
          </button>
        )}
      </header>
      <StudyFocus onChange={() => setParams({}, { replace: true })} />
      {detail ? (
        <Link className={`${link} mb-3`} to={returnUrl}>
          <ArrowLeft size={16} />
          Back to {updates ? 'updates' : 'library'}
        </Link>
      ) : (
        <>
          <div
            className="mb-4 flex flex-wrap gap-1"
            role="group"
            aria-label={updates ? 'Update filters' : 'Library filters'}
          >
            {tabs.map(name => (
              <button
                key={name}
                aria-pressed={tab === name}
                className={`min-h-11 grow rounded-xl px-2 text-sm sm:grow-0 sm:px-3 font-semibold ${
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
                    ? 'Search courses'
                    : books
                      ? 'Search ebooks'
                      : 'Find a topic or ask a question'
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
        <PracticeCourses key={exam?.id} search={search} examId={exam?.id} />
      ) : query.isLoading ? (
        <p role="status" className="py-5">
          Loading…
        </p>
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
                    : tab === 'Saved'
                      ? 'Nothing saved yet'
                      : 'No resources in this view yet'}
              </h2>
              <p className={secondary}>
                {tab === 'Saved' && !search && !detail
                  ? 'Use Save to keep a resource here.'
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
                    <article key={book.id} className={`${panel} p-5`}>
                      <h2 className="text-xl font-bold">{book.title}</h2>
                      <p className={secondary}>
                        {book.author} · {book.totalChapters} chapters
                      </p>
                      <Link
                        className={link}
                        to={`/ebook/${encodeURIComponent(book.id)}${
                          lastRead.has(book.id)
                            ? `/${encodeURIComponent(lastRead.get(book.id) ?? '')}`
                            : ''
                        }`}
                      >
                        {lastRead.has(book.id) ? 'Continue reading' : 'Open ebook'}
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
