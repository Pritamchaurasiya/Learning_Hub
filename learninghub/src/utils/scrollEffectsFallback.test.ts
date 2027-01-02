import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initScrollEffectsFallback } from './scrollEffectsFallback'

const originalMatchMedia = window.matchMedia
const originalCSS = globalThis.CSS
const originalIO = globalThis.IntersectionObserver
const originalRaf = window.requestAnimationFrame
const originalCancelRaf = window.cancelAnimationFrame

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

describe('initScrollEffectsFallback', () => {
  let observedInstances: Array<{
    options: IntersectionObserverInit | undefined
    observe: ReturnType<typeof vi.fn>
    unobserve: ReturnType<typeof vi.fn>
    disconnect: ReturnType<typeof vi.fn>
    trigger: (entries: Partial<IntersectionObserverEntry>[]) => void
  }>

  beforeEach(() => {
    document.body.innerHTML = ''
    document.documentElement.style.removeProperty('--lh-scroll-progress')
    delete document.documentElement.dataset.lhScrollSource
    mockReducedMotion(false)
    observedInstances = []

    globalThis.CSS = {
      supports: vi.fn().mockReturnValue(false),
    } as unknown as typeof CSS

    class MockIntersectionObserver {
      options: IntersectionObserverInit | undefined
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
      private cb: IntersectionObserverCallback

      constructor(cb: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        this.cb = cb
        this.options = options
        observedInstances.push(this)
      }

      trigger(entries: Partial<IntersectionObserverEntry>[]) {
        this.cb(entries as IntersectionObserverEntry[], this as unknown as IntersectionObserver)
      }
    }

    globalThis.IntersectionObserver =
      MockIntersectionObserver as unknown as typeof IntersectionObserver

    window.requestAnimationFrame = cb => {
      cb(0)
      return 42
    }
    window.cancelAnimationFrame = vi.fn()
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    globalThis.CSS = originalCSS
    globalThis.IntersectionObserver = originalIO
    window.requestAnimationFrame = originalRaf
    window.cancelAnimationFrame = originalCancelRaf
    delete document.documentElement.dataset.lhScrollSource
    document.documentElement.style.removeProperty('--lh-scroll-progress')
    vi.restoreAllMocks()
  })

  it('tracks window scroll progress and reveals elements with root=null when no container is passed', () => {
    const el = document.createElement('section')
    el.className = 'lh-reveal-on-scroll'
    document.body.appendChild(el)

    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 2000,
    })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 })
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 500 })

    const cleanup = initScrollEffectsFallback()

    expect(document.documentElement.dataset.lhScrollSource).toBeUndefined()
    expect(document.documentElement.style.getPropertyValue('--lh-scroll-progress')).toBe('0.5')
    expect(observedInstances).toHaveLength(1)
    expect(observedInstances[0]!.options?.root).toBeNull()
    expect(el.dataset.revealState).toBe('pending')

    observedInstances[0]!.trigger([{ isIntersecting: true, target: el }])
    expect(el.dataset.revealState).toBe('visible')
    expect(observedInstances[0]!.unobserve).toHaveBeenCalledWith(el)

    cleanup()
    expect(observedInstances[0]!.disconnect).toHaveBeenCalledTimes(1)
  })

  it('scopes scroll progress and IntersectionObserver root to scrollContainer and avoids NaN on zero overflow', () => {
    const container = document.createElement('main')
    container.id = 'main-content'
    const innerReveal = document.createElement('div')
    innerReveal.className = 'lh-reveal-on-scroll'
    const outerReveal = document.createElement('div')
    outerReveal.className = 'lh-reveal-on-scroll'
    container.appendChild(innerReveal)
    document.body.appendChild(container)
    document.body.appendChild(outerReveal)

    Object.defineProperty(container, 'scrollHeight', { configurable: true, value: 600 })
    Object.defineProperty(container, 'clientHeight', { configurable: true, value: 600 })
    Object.defineProperty(container, 'scrollTop', { configurable: true, value: 0, writable: true })

    // Even when CSS reports native scroll-timeline support, container mode still runs JS fallback
    globalThis.CSS = {
      supports: vi.fn((prop: string) => prop === 'animation-timeline'),
    } as unknown as typeof CSS

    const cleanup = initScrollEffectsFallback(container)

    expect(document.documentElement.dataset.lhScrollSource).toBe('container')
    // Zero overflow must clamp cleanly to '0' (never NaN or Infinity)
    expect(document.documentElement.style.getPropertyValue('--lh-scroll-progress')).toBe('0')
    expect(container.style.getPropertyValue('--lh-scroll-progress')).toBe('0')
    expect(observedInstances[0]!.options?.root).toBe(container)
    expect(observedInstances[0]!.observe).toHaveBeenCalledWith(innerReveal)
    expect(observedInstances[0]!.observe).not.toHaveBeenCalledWith(outerReveal)

    Object.defineProperty(container, 'scrollHeight', { configurable: true, value: 1400 })
    Object.defineProperty(container, 'scrollTop', {
      configurable: true,
      value: 600,
      writable: true,
    })
    container.dispatchEvent(new Event('scroll'))
    expect(container.style.getPropertyValue('--lh-scroll-progress')).toBe('0.75')
    expect(document.documentElement.style.getPropertyValue('--lh-scroll-progress')).toBe('0.75')

    cleanup()
    expect(document.documentElement.dataset.lhScrollSource).toBeUndefined()
    expect(container.style.getPropertyValue('--lh-scroll-progress')).toBe('')
    expect(document.documentElement.style.getPropertyValue('--lh-scroll-progress')).toBe('')
    expect(observedInstances[0]!.disconnect).toHaveBeenCalledTimes(1)
  })

  it('marks reveals immediately visible under prefers-reduced-motion', () => {
    mockReducedMotion(true)
    const el = document.createElement('section')
    el.className = 'lh-reveal-on-scroll'
    document.body.appendChild(el)

    const cleanup = initScrollEffectsFallback()
    expect(el.dataset.revealState).toBe('visible')
    expect(observedInstances).toHaveLength(0)
    cleanup()
  })

  it('cancels pending rAF on cleanup', () => {
    const callbacks: FrameRequestCallback[] = []
    window.requestAnimationFrame = cb => {
      callbacks.push(cb)
      return 99
    }

    const cleanup = initScrollEffectsFallback()
    window.dispatchEvent(new Event('scroll'))
    cleanup()
    expect(window.cancelAnimationFrame).toHaveBeenCalledWith(99)
  })
})
