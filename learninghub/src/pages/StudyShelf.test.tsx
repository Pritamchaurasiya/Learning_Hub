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
  it('opens legacy ebook links and resumes the saved chapter without fetching lessons', async () => {
    vi.mocked(fetchApi).mockImplementation(async url => {
      if (url === '/ebooks') return { data: [{ id: 'book', title: 'Processes', totalChapters: 3 }] }
      if (url === '/ebooks/reading-list')
        return { data: [{ ebookId: 'book', lastChapterId: 'chapter-2' }] }
      return { data: [] }
    })
    render(<StudyShelf />, { route: '/library?tab=ebooks' })
    expect(await screen.findByText('Continue reading')).toHaveAttribute(
      'href',
      '/ebook/book/chapter-2'
    )
    expect(vi.mocked(fetchApi).mock.calls.some(([url]) => url.startsWith('/study/lessons'))).toBe(
      false
    )
  })
  it('shows the matching course with direct practice links', async () => {
    vi.mocked(fetchApi).mockImplementation(async url =>
      url.startsWith('/courses?')
        ? {
            data: [{ id: 'exam-1', title: 'Pipelines', examName: 'BCA' }],
            meta: { hasNext: false },
          }
        : { data: [] }
    )
    render(<StudyShelf />, { route: '/library?view=Courses' })
    expect(await screen.findByText('View course')).toHaveAttribute('href', '/course/exam-1')
    expect(screen.getByText(/Tests A\+/)).toHaveAttribute('href', '/tests-a/exam-1')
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
  it('offers retry when the API fails without showing sample alerts', async () => {
    vi.mocked(fetchApi).mockRejectedValue(new Error('offline'))
    render(<StudyShelf updates />, { route: '/updates' })
    expect(await screen.findByText('Try again')).toBeInTheDocument()
    expect(screen.queryByRole('article')).toBeNull()
  })
})
