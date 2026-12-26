import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { StudyLoading } from './StudyLoading'

afterEach(() => vi.useRealTimers())

it('shows a slow connection hint only during a long load and restarts after reconnect', () => {
  vi.useFakeTimers()
  const { rerender, unmount } = render(<StudyLoading label="Opening book…" />)
  const status = screen.getByRole('status')
  expect(status).toHaveTextContent('Opening book')
  expect(status).not.toHaveTextContent('Still connecting')
  act(() => vi.advanceTimersByTime(6000))
  expect(status).toHaveTextContent('Still connecting')
  rerender(<StudyLoading label="Opening book…" paused />)
  expect(status).toHaveTextContent('offline')
  expect(status).not.toHaveTextContent('Still connecting')
  rerender(<StudyLoading label="Opening book…" />)
  expect(status).not.toHaveTextContent('Still connecting')
  unmount()
  expect(vi.getTimerCount()).toBe(0)
})
