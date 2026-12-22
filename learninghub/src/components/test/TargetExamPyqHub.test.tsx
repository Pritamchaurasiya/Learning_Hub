import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render as renderView, screen, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { TargetExamPyqHub } from './TargetExamPyqHub'
import { fetchApi } from '../../utils/api'

vi.mock('../../utils/api', () => ({ fetchApi: vi.fn() }))

function render(view: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })
  return renderView(<QueryClientProvider client={client}>{view}</QueryClientProvider>)
}

const paper = {
  id: 'paper-1',
  title: 'Physics paper',
  exam: { slug: 'jee-mains', name: 'JEE Main' },
  pyqShift: '27 Jan Shift 1',
  pyqYear: 2024,
  totalMarks: 120,
  timeLimit: 90,
  question_count: 30,
  sections: [{ id: 's1', title: 'Optics', maxQuestionsToAttempt: 10 }],
}
const other = {
  ...paper,
  id: 'paper-2',
  title: 'Computer science',
  exam: { slug: 'gate-cs', name: 'GATE' },
  pyqYear: 2025,
  sections: undefined,
}
const response = (papers: (typeof paper | typeof other)[], page = 1, pages = 1) => ({
  status: 'success',
  data: { papers, meta: { page, pages } },
})

describe('Previous year paper catalog', () => {
  beforeEach(() => {
    vi.mocked(fetchApi)
      .mockReset()
      .mockResolvedValue(response([paper, other]))
  })

  it('shows the loaded metrics and passes the API paper to both actions', async () => {
    const onStart = vi.fn()
    const onDownload = vi.fn()
    render(<TargetExamPyqHub onStartTest={onStart} onDownloadOffline={onDownload} />)
    expect(await screen.findByText('Physics paper')).toBeVisible()
    expect(screen.getByText('2024 · 27 Jan Shift 1')).toBeVisible()
    expect(screen.getAllByText('90 min')).toHaveLength(2)
    expect(screen.getAllByText('120 marks')).toHaveLength(2)
    expect(screen.getByText('0 sections')).toBeVisible()
    fireEvent.click(screen.getAllByRole('button', { name: 'Start test' })[0])
    fireEvent.click(screen.getAllByRole('button', { name: /download for offline study/i })[0])
    expect(onStart).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'paper-1',
        time_limit_minutes: 90,
        total_marks: 120,
        question_count: 30,
      })
    )
    expect(onDownload).toHaveBeenCalledWith(onStart.mock.calls[0][0])
  })

  it('combines exam, year, shift and subject without another API call', async () => {
    render(<TargetExamPyqHub onStartTest={vi.fn()} />)
    await screen.findByText('Physics paper')
    fireEvent.change(screen.getByLabelText('Search papers'), {
      target: { value: 'optics 2024 jan' },
    })
    expect(screen.queryByText('Computer science')).toBeNull()
    expect(screen.getByText('Physics paper')).toBeVisible()
    fireEvent.change(screen.getByLabelText('Filter by exam year'), { target: { value: '2025' } })
    expect(screen.getByText(/No matching papers/)).toBeVisible()
    fireEvent.change(screen.getByLabelText('Search papers'), { target: { value: '' } })
    expect(screen.getByText('Computer science')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: /JEE Main/i }))
    expect(screen.getByText(/No matching papers/)).toBeVisible()
    expect(fetchApi).toHaveBeenCalledTimes(1)
  })

  it('retains the first page on failure and deduplicates a retried second page', async () => {
    vi.mocked(fetchApi)
      .mockResolvedValueOnce(response([paper], 1, 2))
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(response([paper, other], 2, 2))
    render(<TargetExamPyqHub onStartTest={vi.fn()} />)
    fireEvent.click(await screen.findByText('Load more papers'))
    const button = await screen.findByText('Retry next page')
    expect(screen.getByText('Physics paper')).toBeVisible()
    fireEvent.click(button)
    expect(await screen.findByText('Computer science')).toBeVisible()
    expect(screen.getAllByText('Physics paper')).toHaveLength(1)
    expect(screen.queryByText('Load more papers')).toBeNull()
  })

  it('keeps an empty live list empty and supports a real retry after an outage', async () => {
    vi.mocked(fetchApi)
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(response([]))
    render(<TargetExamPyqHub onStartTest={vi.fn()} />)
    fireEvent.click(await screen.findByText('Retry papers'))
    expect(await screen.findByText(/No matching papers/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Start test' })).toBeNull()
  })
})
