import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TestHeroHeader } from './TestHeroHeader'

let mockUser: { username: string; role?: string } | null = null

vi.mock('../../stores/useStore', () => ({
  useStore: (selector: (state: unknown) => unknown) => selector({ auth: { user: mockUser } }),
}))

const renderHeader = () => {
  const handlers = {
    onOpenImportModal: vi.fn(),
    onOpenManualModal: vi.fn(),
    onOpenAIModal: vi.fn(),
  }
  render(
    <MemoryRouter>
      <TestHeroHeader {...handlers} />
    </MemoryRouter>
  )
  return handlers
}

describe('TestHeroHeader role-based actions', () => {
  beforeEach(() => {
    mockUser = null
  })

  it('always shows the AI mock action', () => {
    mockUser = { username: 'sam', role: 'STUDENT' }
    const { onOpenAIModal } = renderHeader()
    fireEvent.click(screen.getByRole('button', { name: /AI Custom Mock/i }))
    expect(onOpenAIModal).toHaveBeenCalledTimes(1)
  })

  it.each(['STUDENT', undefined])('hides content-management actions for role %s', role => {
    mockUser = { username: 'sam', role }
    renderHeader()
    expect(screen.queryByRole('button', { name: /Create Custom Test/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Import Questions/i })).not.toBeInTheDocument()
  })

  it.each(['INSTRUCTOR', 'admin', 'SUPERADMIN'])(
    'shows and wires content-management actions for role %s',
    role => {
      mockUser = { username: 'teach', role }
      const { onOpenManualModal, onOpenImportModal } = renderHeader()
      fireEvent.click(screen.getByRole('button', { name: /Create Custom Test/i }))
      fireEvent.click(screen.getByRole('button', { name: /Import Questions/i }))
      expect(onOpenManualModal).toHaveBeenCalledTimes(1)
      expect(onOpenImportModal).toHaveBeenCalledTimes(1)
    }
  )
})
