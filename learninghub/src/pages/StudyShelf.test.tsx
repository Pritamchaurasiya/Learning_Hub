import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '../test/test-utils'
import { useStore } from '../stores/useStore'
import { useLearningContextStore } from '../stores/useLearningContextStore'
import { fetchApi } from '../utils/api'
import StudyShelf from './StudyShelf'

vi.mock('../utils/api', () => ({ fetchApi: vi.fn() }))
const path = { id: 'study-bca', slug: 'bca', name: 'BCA', countryId: 'in' }
const lesson = {
  id: 'one',
  title: 'Pipeline stages',
  summary: 'Overlap instructions',
  detail: 'Five stages',
  takeaway: 'Count cycles',
  exam: path,
  practiceId: 'test-1',
  saved: false,
}
const auth = useStore.getState().auth
describe('Study shelf', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useStore.setState({
      auth: {
        isAuthenticated: true,
        isHydrated: true,
        user: { id: 'student', username: 'A' } as NonNullable<typeof auth.user>,
      },
    })
    useLearningContextStore
      .getState()
      .reconcileWithUser({ examId: path.id, exam: path, countryId: path.countryId, subjectIds: [] })
    vi.mocked(fetchApi).mockImplementation(async url => {
      if (url === '/study/paths') return { data: [path] }
      if (url.startsWith('/study/lessons')) return { data: [lesson] }
      if (url.startsWith('/updates'))
        return { data: [{ ...lesson, source: 'University', url: 'https://example.org/notice' }] }
      return { data: [] }
    })
  })
  afterEach(() => {
    useStore.setState({ auth })
    useLearningContextStore.getState().clearContext()
  })
  it('scopes search to the selected path and retrieves a takeaway without new requests', async () => {
    render(<StudyShelf />, { route: '/library' })
    expect(await screen.findByText(lesson.title)).toBeInTheDocument()
    expect(fetchApi).toHaveBeenCalledWith('/study/lessons?examId=study-bca', expect.anything())
    const calls = vi.mocked(fetchApi).mock.calls.length
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pipline' } })
    expect(await screen.findByText(lesson.takeaway)).toBeInTheDocument()
    expect(fetchApi).toHaveBeenCalledTimes(calls)
    expect(screen.getByText('Start practice')).toHaveAttribute('href', '/tests-a/test-1')
  })
  it('keeps the answer hidden until requested in revision mode', async () => {
    render(<StudyShelf />, { route: '/library?view=Revision' })
    const button = await screen.findByText('Reveal answer')
    expect(screen.queryByText(lesson.takeaway)).toBeNull()
    fireEvent.click(button)
    expect(screen.getByText(lesson.takeaway)).toBeInTheDocument()
  })
  it('shows original sources and requests only the user’s saved notices', async () => {
    render(<StudyShelf updates />, { route: '/updates' })
    expect(await screen.findByText('Official source')).toHaveAttribute(
      'href',
      'https://example.org/notice'
    )
    fireEvent.click(screen.getByText('Saved'))
    await waitFor(() =>
      expect(fetchApi).toHaveBeenCalledWith(
        '/updates?examId=study-bca&saved=true',
        expect.anything()
      )
    )
  })
  it('loads focused courses on demand without loading lessons and links to the course', async () => {
    vi.mocked(fetchApi).mockImplementation(async url => {
      if (url.startsWith('/courses?'))
        return {
          data: [
            {
              id: 'c1',
              title: 'Logic gates',
              description: 'Truth tables',
              examName: 'BCA',
              difficulty: 'MEDIUM',
              timeLimit: 20,
            },
          ],
          meta: { total: 1, page: 1, hasNext: false },
        }
      return { data: [path] }
    })
    render(<StudyShelf />, { route: '/library?view=Courses' })
    expect(await screen.findByRole('link', { name: /Logic gates/ })).toHaveAttribute(
      'href',
      '/course/c1'
    )
    fireEvent.change(screen.getByLabelText('Course difficulty'), { target: { value: 'easy' } })
    await waitFor(() =>
      expect(fetchApi).toHaveBeenCalledWith(
        expect.stringMatching(/courses.*examId=study-bca.*difficulty=easy/),
        expect.anything()
      )
    )
    expect(vi.mocked(fetchApi).mock.calls.some(([url]) => url.startsWith('/study/lessons'))).toBe(
      false
    )
  })

  it('filters notice sources before pagination', async () => {
    render(<StudyShelf updates />, { route: '/updates' })
    fireEvent.click(await screen.findByRole('button', { name: 'Official sources' }))
    await waitFor(() =>
      expect(fetchApi).toHaveBeenCalledWith(
        '/updates?examId=study-bca&source=official',
        expect.anything()
      )
    )
  })

  it('searches across cursor pages and keeps the selected date range', async () => {
    vi.mocked(fetchApi).mockImplementation(async url => {
      if (url === '/study/paths') return { data: [path] }
      if (url.includes('q=dates'))
        return {
          data: [
            { ...lesson, title: 'Exam dates', source: 'NTA', eventAt: '2100-05-20T18:30:00.000Z' },
          ],
          meta: { next: null },
        }
      return { data: [{ ...lesson, source: 'NTA' }], meta: { next: 'next-id' } }
    })
    render(<StudyShelf updates />, { route: '/updates' })
    fireEvent.change(await screen.findByLabelText('Update dates'), {
      target: { value: 'upcoming' },
    })
    await screen.findByText(lesson.title)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'dates' } })
    expect(await screen.findByText('Exam dates')).toBeInTheDocument()
    expect(fetchApi).toHaveBeenCalledWith(
      '/updates?examId=study-bca&when=upcoming&q=dates',
      expect.anything()
    )
    expect(screen.getByText('Add to calendar')).toBeInTheDocument()
  })
  it('confirms a bookmark without reloading the feed', async () => {
    render(<StudyShelf updates />, { route: '/updates' })
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Saved' })).toHaveLength(2))
    expect(
      vi.mocked(fetchApi).mock.calls.filter(([url]) => url.startsWith('/updates'))
    ).toHaveLength(1)
    expect(fetchApi).toHaveBeenCalledWith('/study/saved/one', { method: 'PUT' })
  })
  it('opens existing ebook links without fetching lessons', async () => {
    render(<StudyShelf />, { route: '/library?tab=ebooks' })
    expect(screen.getByRole('button', { name: 'Ebooks' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(fetchApi).toHaveBeenCalledWith('/ebooks', expect.anything()))
    expect(vi.mocked(fetchApi).mock.calls.some(([url]) => url.startsWith('/study/lessons'))).toBe(
      false
    )
  })

  it.each([true, false])('loads a private note with combined API = %s', async combined => {
    vi.mocked(fetchApi).mockImplementation(async url => {
      if (url === '/study/paths') return { data: [path] }
      if (url.startsWith('/study/lessons')) return { data: [lesson] }
      if (url.endsWith('/notes'))
        return { data: { notes: 'Review cycles', ...(combined && { completed: true }) } }
      if (url.endsWith('/progress')) return { data: { completed: true } }
      throw new Error('Unexpected request')
    })
    render(<StudyShelf />, { route: '/library?lesson=one' })
    expect(await screen.findByDisplayValue('Review cycles')).toBeInTheDocument()
    expect(screen.getByText('Mark as unread')).toHaveAttribute('aria-pressed', 'true')
    expect(
      vi.mocked(fetchApi).mock.calls.filter(([url]) => url.endsWith('/progress'))
    ).toHaveLength(combined ? 0 : 1)
  })

  it('indexes each lesson once across overlapping pages', async () => {
    vi.mocked(fetchApi).mockImplementation(async url => {
      if (url === '/study/paths') return { data: [path] }
      if (url.includes('cursor='))
        return { data: [lesson, { ...lesson, id: 'two', title: 'Memory types' }] }
      return { data: [lesson], meta: { next: 'page2' } }
    })
    render(<StudyShelf />, { route: '/library' })
    fireEvent.click(await screen.findByText(/Load more/))
    expect(await screen.findByText('Memory types')).toBeInTheDocument()
    expect(screen.getAllByText(lesson.title)).toHaveLength(1)
  })
  it('offers retry when the API fails without showing sample alerts', async () => {
    vi.mocked(fetchApi).mockRejectedValue(new Error('offline'))
    render(<StudyShelf updates />, { route: '/updates' })
    expect(await screen.findByText('Try again')).toBeInTheDocument()
    expect(screen.queryByRole('article')).toBeNull()
  })
})
