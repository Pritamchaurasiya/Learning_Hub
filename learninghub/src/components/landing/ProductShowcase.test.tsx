import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import { render } from '../../test/test-utils'
import {
  ProductShowcase,
  binarySearchTrace,
  computeIrtProbability,
  computeRollingPhysics,
} from './ProductShowcase'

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

describe('ProductShowcase interactive mini-labs', () => {
  afterEach(() => {
    window.matchMedia = originalMatchMedia
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('supports WAI-ARIA roving tabIndex and Arrow/Home/End keyboard navigation with focus movement', () => {
    mockReducedMotion(false)
    render(<ProductShowcase />)

    const tabs = screen.getAllByRole('tab')
    expect(tabs).toHaveLength(4)
    expect(tabs[0]).toHaveAttribute('tabindex', '0')
    expect(tabs[1]).toHaveAttribute('tabindex', '-1')

    tabs[0]!.focus()
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' })
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[1]).toHaveAttribute('tabindex', '0')
    expect(tabs[0]).toHaveAttribute('tabindex', '-1')
    expect(document.activeElement).toBe(tabs[1])

    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'End' })
    expect(tabs[3]).toHaveAttribute('aria-selected', 'true')
    expect(document.activeElement).toBe(tabs[3])

    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Home' })
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(document.activeElement).toBe(tabs[0])

    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowLeft' })
    expect(tabs[3]).toHaveAttribute('aria-selected', 'true')
    expect(document.activeElement).toBe(tabs[3])
  })

  it('uses GPU CSS animationPlayState with zero setInterval ticks and advances on animationEnd', () => {
    vi.useFakeTimers()
    const intervalSpy = vi.spyOn(window, 'setInterval')
    mockReducedMotion(false)

    render(<ProductShowcase />)
    expect(intervalSpy).not.toHaveBeenCalled()

    const activeFill = document.querySelector('.lh-showcase-tab-fill.is-running') as HTMLElement
    expect(activeFill.style.animationPlayState).toBe('running')

    const toggle = screen.getByRole('button', { name: 'Pause showcase auto-advance' })
    fireEvent.click(toggle)
    expect(activeFill.style.animationPlayState).toBe('paused')
    expect(screen.getByRole('button', { name: 'Play showcase auto-advance' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Play showcase auto-advance' }))
    expect(activeFill.style.animationPlayState).toBe('running')

    const currentFill = document.querySelector('.lh-showcase-tab-fill.is-running') as HTMLElement
    expect(currentFill).toBeTruthy()
    fireEvent(currentFill, new Event('webkitAnimationEnd', { bubbles: true }))
    fireEvent.animationEnd(currentFill)
    expect(screen.getAllByRole('tab')[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('defaults to paused under prefers-reduced-motion', () => {
    mockReducedMotion(true)
    render(<ProductShowcase />)
    expect(screen.getByRole('button', { name: 'Play showcase auto-advance' })).toBeInTheDocument()
  })

  it('computes real physics in Solve lab and pauses autoplay on interaction', () => {
    mockReducedMotion(false)
    render(<ProductShowcase />)

    const sphereAccel = computeRollingPhysics('sphere', 20).accel.toFixed(2)
    expect(screen.getByTestId('solve-accel')).toHaveTextContent(`a = ${sphereAccel} m/s²`)

    fireEvent.click(screen.getByRole('button', { name: /Thin hoop/i }))
    const hoopAccel = computeRollingPhysics('hoop', 20).accel.toFixed(2)
    expect(screen.getByTestId('solve-accel')).toHaveTextContent(`a = ${hoopAccel} m/s²`)
    expect(Number(hoopAccel)).toBeLessThan(Number(sphereAccel))
    // Autoplay paused automatically on mini-lab interaction
    expect(screen.getByRole('button', { name: 'Play showcase auto-advance' })).toBeInTheDocument()
  })

  it('updates IRT logistic probabilities accurately when slider θ moves', () => {
    mockReducedMotion(false)
    render(<ProductShowcase />)

    fireEvent.click(screen.getByRole('tab', { name: /02 · Assess/i }))
    const slider = screen.getByRole('slider', { name: /Ability θ/i })
    fireEvent.change(slider, { target: { value: '1.6' } })

    const expectedAlg = Math.round(computeIrtProbability(1.6, 1.6) * 100)
    const expectedKin = Math.round(computeIrtProbability(1.6, -1.2) * 100)
    expect(screen.getByTestId('irt-algorithms')).toHaveTextContent(`${expectedAlg}%`)
    expect(screen.getByTestId('irt-kinematics')).toHaveTextContent(`${expectedKin}%`)
  })

  it('traces Binary Search pointers accurately for found and missing targets', () => {
    const foundSteps = binarySearchTrace([2, 5, 8, 12, 16, 23, 38, 47], 23)
    expect(foundSteps[foundSteps.length - 1]?.foundIndex).toBe(5)

    mockReducedMotion(false)
    render(<ProductShowcase />)
    fireEvent.click(screen.getByRole('tab', { name: /03 · Code/i }))

    // Default target 23: step 1 -> step 2 finds index 5
    expect(screen.getByText(/Step 1 \/ 2/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Step Forward/i }))
    expect(screen.getByText(/Found 23 at index 5 in 2 steps/i)).toBeInTheDocument()

    // Missing target 19 reports not found
    const targetsGroup = screen.getByRole('group', { name: 'Search target value' })
    fireEvent.click(within(targetsGroup).getByRole('button', { name: '19' }))
    const forwardBtn = screen.getByRole('button', { name: /Step Forward/i })
    while (!forwardBtn.hasAttribute('disabled')) {
      fireEvent.click(forwardBtn)
    }
    expect(screen.getByText(/Not found after/i)).toBeInTheDocument()
  })

  it('updates FSRS stability/interval genuinely on Again/Good/Easy and resets cleanly', () => {
    mockReducedMotion(false)
    render(<ProductShowcase />)
    fireEvent.click(screen.getByRole('tab', { name: /04 · Retain/i }))

    expect(screen.getByTestId('fsrs-stability')).toHaveTextContent('2.0d')
    fireEvent.click(screen.getByRole('button', { name: /Good/i }))
    expect(screen.getByTestId('fsrs-stability')).toHaveTextContent('5.4d')
    fireEvent.click(screen.getByRole('button', { name: /Easy/i }))
    const easyVal = parseFloat(screen.getByTestId('fsrs-stability').textContent ?? '0')
    expect(easyVal).toBeGreaterThan(10)

    fireEvent.click(screen.getByRole('button', { name: /Again/i }))
    const lapsedVal = parseFloat(screen.getByTestId('fsrs-stability').textContent ?? '0')
    expect(lapsedVal).toBeLessThanOrEqual(2.0)

    fireEvent.click(screen.getByRole('button', { name: 'Reset card' }))
    expect(screen.getByTestId('fsrs-stability')).toHaveTextContent('2.0d')
  })

  it('switches cleanly to the lazy-loaded 12s Reel tab', async () => {
    mockReducedMotion(true)
    render(<ProductShowcase />)

    fireEvent.click(screen.getByRole('button', { name: /Watch 12s Reel/i }))
    expect(await screen.findByText(/LearningHub 12-second product overview/i)).toBeInTheDocument()
  })
})
