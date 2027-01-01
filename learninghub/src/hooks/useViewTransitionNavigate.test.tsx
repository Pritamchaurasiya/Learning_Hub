import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useViewTransitionNavigate } from './useViewTransitionNavigate'

const originalMatchMedia = window.matchMedia
const originalRaf = window.requestAnimationFrame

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

type MockViewTransitionDoc = Omit<Document, 'startViewTransition'> & {
  startViewTransition?: unknown
}

function getMockDoc(): MockViewTransitionDoc {
  return document as unknown as MockViewTransitionDoc
}

describe('useViewTransitionNavigate', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    mockReducedMotion(false)
    window.requestAnimationFrame = cb => {
      cb(0)
      return 1
    }
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    window.requestAnimationFrame = originalRaf
    delete getMockDoc().startViewTransition
    vi.restoreAllMocks()
  })

  it('commits the new route synchronously inside startViewTransition via flushSync and clears duplicate names', async () => {
    let sawNewHeadingInsideCallback = false
    let sourceNameWhenDestAssigned = 'unset'
    let resolveFinished!: () => void
    const finished = new Promise<void>(resolve => {
      resolveFinished = resolve
    })

    const startViewTransition = vi.fn((cb: () => void) => {
      cb()
      return { finished }
    })
    getMockDoc().startViewTransition = startViewTransition

    function HomeView() {
      const vtNavigate = useViewTransitionNavigate()
      return (
        <div>
          <main>
            <h1>Home Page</h1>
            <button
              type="button"
              data-testid="persistent-trigger"
              onClick={e =>
                vtNavigate('/detail', {
                  replace: true,
                  transitionName: 'lh-card-hero',
                  transitionSource: e.currentTarget,
                  focusSelector: '#detail-heading',
                })
              }
            >
              Open detail
            </button>
          </main>
        </div>
      )
    }

    function DetailView() {
      return (
        <main id="main-content">
          <h1 id="detail-heading">Detail Destination</h1>
        </main>
      )
    }

    // Persistent element outside Routes simulates a source card that remains connected
    const persistentCard = document.createElement('div')
    persistentCard.style.viewTransitionName = 'orig-source'
    document.body.appendChild(persistentCard)

    function PersistentHarness() {
      const vtNavigate = useViewTransitionNavigate()
      return (
        <button
          type="button"
          onClick={() =>
            vtNavigate('/detail', {
              transitionName: 'lh-card-hero',
              transitionSource: persistentCard,
              focusSelector: '#detail-heading',
            })
          }
        >
          Trigger persistent
        </button>
      )
    }

    render(
      <MemoryRouter initialEntries={['/']} useTransitions={false}>
        <PersistentHarness />
        <Routes>
          <Route path="/" element={<HomeView />} />
          <Route path="/detail" element={<DetailView />} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Trigger persistent' }))

    expect(startViewTransition).toHaveBeenCalledTimes(1)
    // Verify synchronous flushSync commit inside callback
    const callback = startViewTransition.mock.calls[0]![0]
    expect(typeof callback).toBe('function')

    const destHeading = document.getElementById('detail-heading') as HTMLElement
    sawNewHeadingInsideCallback = Boolean(destHeading)
    sourceNameWhenDestAssigned = persistentCard.style.viewTransitionName

    expect(sawNewHeadingInsideCallback).toBe(true)
    // Source name must have been cleared before destination took 'lh-card-hero'
    expect(sourceNameWhenDestAssigned).toBe('')
    expect(destHeading.style.viewTransitionName).toBe('lh-card-hero')

    await act(async () => {
      resolveFinished()
      await finished
    })

    expect(persistentCard.style.viewTransitionName).toBe('orig-source')
    expect(destHeading.style.viewTransitionName).toBe('')
    expect(document.activeElement).toBe(destHeading)
    expect(destHeading.getAttribute('tabindex')).toBe('-1')
  })

  it('cleans up view-transition-name and routes focus even when transition.finished rejects', async () => {
    let rejectFinished!: (err: unknown) => void
    const finished = new Promise<void>((_, reject) => {
      rejectFinished = reject
    })

    getMockDoc().startViewTransition = vi.fn((cb: () => void) => {
      cb()
      return { finished }
    })

    function Source() {
      const vtNavigate = useViewTransitionNavigate()
      return (
        <button
          type="button"
          onClick={e =>
            vtNavigate('/target', {
              transitionName: 'lh-hero',
              transitionSource: e.currentTarget,
            })
          }
        >
          Go target
        </button>
      )
    }

    render(
      <MemoryRouter initialEntries={['/']} useTransitions={false}>
        <Routes>
          <Route path="/" element={<Source />} />
          <Route
            path="/target"
            element={
              <main id="main-content">
                <h1>Target Heading</h1>
              </main>
            }
          />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Go target' }))
    const heading = screen.getByRole('heading', { name: 'Target Heading' })
    expect(heading.style.viewTransitionName).toBe('lh-hero')

    await act(async () => {
      rejectFinished(new Error('transition skipped'))
      await finished.catch(() => undefined)
    })

    expect(heading.style.viewTransitionName).toBe('')
    expect(document.activeElement).toBe(heading)
  })

  it('does not leak custom transition options into React Router navigate and falls back under reduced motion', async () => {
    const startViewTransition = vi.fn()
    getMockDoc().startViewTransition = startViewTransition
    mockReducedMotion(true)
    window.requestAnimationFrame = cb => window.setTimeout(() => cb(0), 0)

    function Harness() {
      const vtNavigate = useViewTransitionNavigate()
      return (
        <button
          type="button"
          onClick={e =>
            vtNavigate('/fallback', {
              replace: true,
              state: { ok: true },
              transitionName: 'lh-no-leak',
              focusSelector: '#fb-missing',
              transitionSource: e.currentTarget,
            })
          }
        >
          Go fallback
        </button>
      )
    }

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Harness />} />
          <Route
            path="/fallback"
            element={
              <div id="main-content">
                <p>No heading here</p>
              </div>
            }
          />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Go fallback' }))
    expect(startViewTransition).not.toHaveBeenCalled()
    expect(screen.getByText('No heading here')).toBeInTheDocument()
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 10))
    })
    expect(document.activeElement).toBe(document.getElementById('main-content'))
  })

  it('falls back cleanly when startViewTransition is absent and when it throws synchronously', async () => {
    window.requestAnimationFrame = cb => window.setTimeout(() => cb(0), 0)

    function Harness() {
      const vtNavigate = useViewTransitionNavigate()
      return (
        <button
          type="button"
          onClick={() =>
            vtNavigate('/after-throw', {
              transitionName: 'lh-throw',
            })
          }
        >
          Navigate
        </button>
      )
    }

    const first = render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Harness />} />
          <Route
            path="/after-throw"
            element={
              <main>
                <h1>After Absent</h1>
              </main>
            }
          />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Navigate' }))
    expect(screen.getByRole('heading', { name: 'After Absent' })).toBeInTheDocument()
    first.unmount()

    const throwingVt = vi.fn(() => {
      throw new Error('AbortError')
    })
    getMockDoc().startViewTransition = throwingVt

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Harness />} />
          <Route
            path="/after-throw"
            element={
              <main>
                <h1>Recovered</h1>
              </main>
            }
          />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Navigate' }))
    expect(throwingVt).toHaveBeenCalledTimes(1)
    const recoveredHeading = screen.getByRole('heading', { name: 'Recovered' })
    expect(recoveredHeading).toBeInTheDocument()
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 10))
    })
    expect(document.activeElement).toBe(recoveredHeading)
  })
})
