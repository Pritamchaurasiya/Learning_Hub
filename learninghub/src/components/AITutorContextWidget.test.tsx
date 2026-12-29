import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  createChatSession: vi.fn(),
  sendMessage: vi.fn(),
  addToast: vi.fn(),
}))

vi.mock('../services/aiTutorService', () => ({
  aiTutorService: {
    createChatSession: mocks.createChatSession,
    sendMessage: mocks.sendMessage,
  },
}))

vi.mock('../stores/useStore', () => ({
  useStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      addToast: mocks.addToast,
      testsA: {
        isActive: false,
        questions: [],
        currentQuestionIndex: 0,
        answers: {},
        results: null,
        testInfo: null,
      },
    }),
}))

import { AITutorContextWidget } from './AITutorContextWidget'

const renderWidget = (topic = 'Math') =>
  render(
    <MemoryRouter>
      <AITutorContextWidget context={{ topic }} />
    </MemoryRouter>
  )

describe('AITutorContextWidget session lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.createChatSession.mockResolvedValue({
      status: 'success',
      data: { id: 'session-1' },
    })
  })

  it('waits for a session before enabling chat input', async () => {
    let resolveSession: (value: { status: string; data: { id: string } }) => void = () =>
      undefined
    mocks.createChatSession.mockImplementation(
      () =>
        new Promise(resolve => {
          resolveSession = resolve
        })
    )

    renderWidget()
    fireEvent.click(screen.getByRole('button', { name: /open socratic teaching assistant/i }))

    expect(screen.getByText('Connecting...')).toBeInTheDocument()
    expect(
      screen.getByPlaceholderText(/ask a question or request a derivation hint/i)
    ).toBeDisabled()
    await waitFor(() => expect(mocks.createChatSession).toHaveBeenCalledOnce())

    resolveSession({ status: 'success', data: { id: 'session-1' } })
    await waitFor(() =>
      expect(
        screen.getByPlaceholderText(/ask a question or request a derivation hint/i)
      ).toBeEnabled()
    )
  })

  it('does not create duplicate sessions when the parent recreates context', async () => {
    let resolveSession: (value: { status: string; data: { id: string } }) => void = () => undefined
    mocks.createChatSession.mockImplementation(
      () =>
        new Promise(resolve => {
          resolveSession = resolve
        })
    )

    const view = renderWidget()
    fireEvent.click(screen.getByRole('button', { name: /open socratic teaching assistant/i }))
    await waitFor(() => expect(mocks.createChatSession).toHaveBeenCalledTimes(1))

    view.rerender(
      <MemoryRouter>
        <AITutorContextWidget context={{ topic: 'Math' }} />
      </MemoryRouter>
    )
    expect(mocks.createChatSession).toHaveBeenCalledTimes(1)

    resolveSession({ status: 'success', data: { id: 'session-1' } })
    await waitFor(() =>
      expect(
        screen.getByPlaceholderText(/ask a question or request a derivation hint/i)
      ).toBeEnabled()
    )
  })

  it('offers a retry when session creation fails', async () => {
    mocks.createChatSession
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce({ status: 'success', data: { id: 'session-2' } })

    renderWidget()
    fireEvent.click(screen.getByRole('button', { name: /open socratic teaching assistant/i }))

    fireEvent.click(await screen.findByRole('button', { name: /retry connection/i }))
    await waitFor(() => expect(mocks.createChatSession).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(
        screen.getByPlaceholderText(/ask a question or request a derivation hint/i)
      ).toBeEnabled()
    )
  })
})
