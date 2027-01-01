import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { render } from '../../test/test-utils'
import { HeroSection } from './HeroSection'

const originalMatchMedia = window.matchMedia

function mockReducedMotion(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? matches : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('HeroSection micro-physics and CodePreview trace', () => {
  afterEach(() => {
    window.matchMedia = originalMatchMedia
    vi.useRealTimers()
  })

  it('transitions Incline data-state across idle, wrong, rolling, and reset', () => {
    render(<HeroSection onStartFree={vi.fn()} onViewDemo={vi.fn()} />)

    const ramp = document.querySelector('.lh-ramp') as SVGElement
    expect(ramp).toHaveAttribute('data-state', 'idle')

    fireEvent.click(screen.getByRole('button', { name: /B\s*\(2\/3\) g sin θ/i }))
    expect(ramp).toHaveAttribute('data-state', 'wrong')

    fireEvent.click(screen.getByRole('button', { name: /A\s*\(5\/7\) g sin θ/i }))
    expect(ramp).toHaveAttribute('data-state', 'rolling')
    expect(screen.getByText('Correct!')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Try again/i }))
    expect(ramp).toHaveAttribute('data-state', 'idle')
  })

  it('renders Result [0, 1] synchronously while animating seen Map step trace and allowing step inspection', () => {
    vi.useFakeTimers()
    mockReducedMotion(false)
    render(<HeroSection onStartFree={vi.fn()} onViewDemo={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /Software Engineering Track/i }))
    fireEvent.click(screen.getByRole('button', { name: /Run example/i }))

    // Result is synchronously present immediately upon click
    expect(screen.getByText('Result [0, 1]')).toBeInTheDocument()
    // Starts at i=0 and advances to i=1
    expect(screen.getByRole('button', { name: 'i=0' })).toHaveAttribute('aria-pressed', 'true')

    act(() => {
      vi.advanceTimersByTime(450)
    })
    expect(screen.getByRole('button', { name: 'i=1' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/in seen → \[0, 1\]/i)).toBeInTheDocument()

    // Clicking step chip selects it directly
    fireEvent.click(screen.getByRole('button', { name: 'i=0' }))
    expect(screen.getByText('2→0')).toBeInTheDocument()

    // Reset clears trace and result
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.queryByText('Result [0, 1]')).not.toBeInTheDocument()
  })

  it('jumps directly to final trace step under prefers-reduced-motion', () => {
    mockReducedMotion(true)
    render(<HeroSection onStartFree={vi.fn()} onViewDemo={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /Software Engineering Track/i }))
    fireEvent.click(screen.getByRole('button', { name: /Run example/i }))

    expect(screen.getByText('Result [0, 1]')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'i=1' })).toHaveAttribute('aria-pressed', 'true')
  })
})
