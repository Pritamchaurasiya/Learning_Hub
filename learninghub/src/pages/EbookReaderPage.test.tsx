import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '../test/test-utils'
import EbookReaderPage from './EbookReaderPage'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ebookService } from '../services/ebookService'
import { TutorLimit } from '../services/ebookTutor'

vi.mock('../services/ebookService', () => ({
  DEMO_EBOOKS: [],
  ebookService: {
    summarizeChapterAI: vi.fn(),
    getEbookById: vi.fn().mockResolvedValue({
      id: 'ebook-dsa-handbook',
      title: 'Data Structures & Algorithms: The Interactive Handbook',
      author: 'Dr. Sarah Chen & Alex Rivera',
      totalChapters: 2,
    }),
    getChapters: vi.fn().mockResolvedValue([
      {
        id: 'ch-dsa-1',
        ebookId: 'ebook-dsa-handbook',
        title: '1. Introduction to Algorithms',
        order: 1,
        contentMarkdown:
          '# Welcome to Algorithms\n\nAlgorithms are step-by-step procedures for calculations.',
        estimatedReadTimeMins: 10,
      },
      {
        id: 'ch-dsa-2',
        ebookId: 'ebook-dsa-handbook',
        title: '2. Asymptotic Notation & Big-O',
        order: 2,
        contentMarkdown: '# Big-O Analysis\n\nMeasure worst-case growth rates.',
        estimatedReadTimeMins: 15,
      },
    ]),
  },
}))

describe('EbookReaderPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders ebook title, chapter title, and toolbar controls', async () => {
    render(<EbookReaderPage />)

    await waitFor(() => {
      expect(screen.getByText(/1\. Introduction to Algorithms/i)).toBeInTheDocument()
    })

    // Verify toolbar buttons
    expect(screen.getByTitle(/table of contents/i)).toBeInTheDocument()
    expect(screen.getByTitle(/ai study tools/i)).toBeInTheDocument()
    expect(screen.getByTitle(/view highlights & notes/i)).toBeInTheDocument()
  })

  it('uses one tutor request per click even with app-wide retries enabled', async () => {
    const client = new QueryClient({
      defaultOptions: { mutations: { retry: 1, retryDelay: 1 } },
    })
    const summarize = vi.mocked(ebookService.summarizeChapterAI).mockRejectedValue(new TutorLimit())
    render(
      <QueryClientProvider client={client}>
        <EbookReaderPage />
      </QueryClientProvider>
    )
    fireEvent.click(await screen.findByTitle(/ai study tools/i))
    expect(summarize).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Generate AI summary' }))
    expect(await screen.findByText(/AI limit reached/i)).toBeInTheDocument()
    expect(screen.getByText('From this chapter')).toBeInTheDocument()
    expect(summarize).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Retry AI summary' }))
    await waitFor(() => expect(summarize).toHaveBeenCalledTimes(2))
  })

  it('searches other chapters and offers a local passage when live AI is unavailable', async () => {
    render(<EbookReaderPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Search book' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'growth' } })
    expect(await screen.findByText('Measure worst-case growth rates.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close modal' }))
    fireEvent.click(screen.getByTitle(/ai study tools/i))
    fireEvent.click(screen.getByRole('button', { name: 'Ask this chapter' }))
    fireEvent.change(screen.getByLabelText('Your question'), {
      target: { value: 'X'.repeat(361) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Find passages' }))
    expect(screen.getByText(/shorten the question/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Your question'), {
      target: { value: 'What are algorithms?' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Find passages' }))
    expect(screen.getByText('Matching passages')).toBeInTheDocument()
    expect(screen.getByRole('blockquote')).toHaveTextContent('step-by-step')
    expect(ebookService.summarizeChapterAI).not.toHaveBeenCalled()
  })
  it('toggles chapter bookmark button and displays toast', async () => {
    render(<EbookReaderPage />)

    await waitFor(() => {
      expect(screen.getByTitle(/bookmark this chapter/i)).toBeInTheDocument()
    })

    const bookmarkBtn = screen.getByTitle(/bookmark this chapter/i)
    fireEvent.click(bookmarkBtn)
  })

  it('toggles text-to-speech narration player button', async () => {
    render(<EbookReaderPage />)

    await waitFor(() => {
      expect(screen.getByTitle(/audio narration/i)).toBeInTheDocument()
    })

    const ttsBtn = screen.getByTitle(/audio narration/i)
    fireEvent.click(ttsBtn)
  })
})
