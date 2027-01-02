import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ContinueWatchingStrip } from './ContinueWatchingStrip'

const mockNavigate = vi.fn()
vi.mock('../../hooks/useViewTransitionNavigate', () => ({
  useViewTransitionNavigate: () => mockNavigate,
}))

describe('ContinueWatchingStrip', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('renders nothing when no local video resume entries exist', () => {
    const { container } = render(
      <MemoryRouter>
        <ContinueWatchingStrip />
      </MemoryRouter>
    )
    expect(container.firstChild).toBeNull()
  })

  it('renders saved videos, navigates on resume, and dismisses entries cleanly', () => {
    localStorage.setItem(
      'lh-vid-lesson-1',
      JSON.stringify({
        time: 95,
        duration: 380,
        title: 'Graph Traversal Basics',
        route: '/courses/cs/lessons/lesson-1',
        updatedAt: Date.now(),
      })
    )

    render(
      <MemoryRouter>
        <ContinueWatchingStrip />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: /Continue watching/i })).toBeInTheDocument()
    expect(screen.getByText('Graph Traversal Basics')).toBeInTheDocument()
    expect(screen.getByText(/Resume at 1:35 \/ 6:20/i)).toBeInTheDocument()
    expect(
      screen.getByRole('progressbar', { name: /Graph Traversal Basics progress/i })
    ).toHaveAttribute('aria-valuenow', '25')

    fireEvent.click(screen.getByRole('button', { name: /^Graph Traversal Basics/i }))
    expect(mockNavigate).toHaveBeenCalledWith('/courses/cs/lessons/lesson-1')

    fireEvent.click(
      screen.getByRole('button', { name: /Remove Graph Traversal Basics from continue watching/i })
    )
    expect(screen.queryByText('Graph Traversal Basics')).not.toBeInTheDocument()
    expect(localStorage.getItem('lh-vid-lesson-1')).toBeNull()
  })
})
