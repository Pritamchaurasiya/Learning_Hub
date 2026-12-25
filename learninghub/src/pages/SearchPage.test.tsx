import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '../test/test-utils'
import SearchPage from './SearchPage'
import { courseService } from '../services/courseService'

vi.mock('../services/courseService', () => ({
  courseService: {
    getCourses: vi.fn(),
  },
}))

vi.mock('../services/aiTutorService', () => ({
  aiTutorService: {
    explainConcept: vi.fn(),
  },
}))

const mockCoursesList = [
  {
    id: 'course-1',
    title: 'Data Structures in Python',
    description: 'Learn arrays, trees, heaps, graphs.',
    level: 'Beginner',
    duration: '10h',
    studentsCount: 250,
    tags: ['Python', 'DSA'],
  },
]

describe('SearchPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(courseService.getCourses).mockResolvedValue({
      status: 'success',
      data: mockCoursesList as any,
    })
  })

  it('renders global search header and input', () => {
    render(<SearchPage />)
    expect(screen.getByText('Global Search')).toBeInTheDocument()
    const searchInput = screen.getByLabelText(/search courses/i)
    expect(searchInput).toBeInTheDocument()
  })

  it('updates query input when user types', () => {
    render(<SearchPage />)
    const searchInput = screen.getByLabelText(/search courses/i)
    fireEvent.change(searchInput, { target: { value: 'Python' } })
    expect(searchInput).toHaveValue('Python')
  })

  it('toggles filters section', () => {
    render(<SearchPage />)
    const filterBtn = screen.getByRole('button', { name: /filters/i })
    expect(filterBtn).toBeInTheDocument()

    fireEvent.click(filterBtn)
    expect(screen.getByText(/Difficulty/i)).toBeInTheDocument()
    expect(screen.getByText(/Phase/i)).toBeInTheDocument()
  })
})

describe('course pages', () => {
  it('keeps page one visible after a failed load, retries and deduplicates overlapping results', async () => {
    const first = mockCoursesList[0]
    const second = { ...first, id: 'course-2', title: 'Advanced Python' }
    const page = (n: number, rows: typeof mockCoursesList) => ({
      status: 'success',
      data: rows as unknown as Awaited<ReturnType<typeof courseService.getCourses>>['data'],
      pagination: { page: n, total: 2, totalPages: 2, limit: 1 },
    })
    vi.mocked(courseService.getCourses)
      .mockResolvedValueOnce(page(1, [first]))
      .mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValueOnce(page(2, [first, second]))
    render(<SearchPage />, { route: '/search?q=Python&difficulty=easy' })
    fireEvent.click(await screen.findByText('Load more courses'))
    const retry = await screen.findByText('Retry next page')
    expect(screen.getByText(first.title)).toBeInTheDocument()
    fireEvent.click(retry)
    expect(await screen.findByText(second.title)).toBeInTheDocument()
    expect(screen.getAllByText(first.title)).toHaveLength(1)
    expect(screen.getByText('Showing 2 of 2 courses')).toBeInTheDocument()
    expect(screen.queryByText('Load more courses')).toBeNull()
    expect(courseService.getCourses).toHaveBeenLastCalledWith(
      { page: '2', q: 'Python', difficulty: 'easy' },
      expect.any(AbortSignal)
    )
  })
})
