import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ScrollRestoration } from './ScrollRestoration'

const originalMatchMedia = window.matchMedia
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

describe('ScrollRestoration', () => {
  let scrollToSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    document.body.innerHTML = ''
    mockReducedMotion(false)
    scrollToSpy = vi.fn()
    window.scrollTo = scrollToSpy as unknown as typeof window.scrollTo
    window.requestAnimationFrame = cb => {
      cb(0)
      return 7
    }
    window.cancelAnimationFrame = vi.fn()
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    window.requestAnimationFrame = originalRaf
    window.cancelAnimationFrame = originalCancelRaf
    vi.restoreAllMocks()
  })

  it('scrolls instantly to top on route change without hash (preferring main#main-content)', () => {
    const main = document.createElement('main')
    main.id = 'main-content'
    const mainScroll = vi.fn()
    main.scrollTo = mainScroll
    document.body.appendChild(main)

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <ScrollRestoration />
      </MemoryRouter>
    )

    expect(mainScroll).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' })
    expect(scrollToSpy).not.toHaveBeenCalled()
  })

  it('scrolls smoothly to decoded #anchor element when motion is allowed', () => {
    const target = document.createElement('section')
    target.id = 'lesson 1'
    const scrollIntoView = vi.fn()
    target.scrollIntoView = scrollIntoView
    document.body.appendChild(target)

    render(
      <MemoryRouter initialEntries={['/courses#lesson%201']}>
        <ScrollRestoration />
      </MemoryRouter>
    )

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  })

  it('uses auto behavior for #anchor scrolling when prefers-reduced-motion is enabled', () => {
    mockReducedMotion(true)
    const target = document.createElement('section')
    target.id = 'lessons'
    const scrollIntoView = vi.fn()
    target.scrollIntoView = scrollIntoView
    document.body.appendChild(target)

    render(
      <MemoryRouter initialEntries={['/#lessons']}>
        <ScrollRestoration />
      </MemoryRouter>
    )

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' })
  })

  it('safely handles malformed percent-encoding hashes without throwing', () => {
    expect(() =>
      render(
        <MemoryRouter initialEntries={['/#%E0%A4%A']}>
          <ScrollRestoration />
        </MemoryRouter>
      )
    ).not.toThrow()

    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' })
  })

  it('skips scroll restoration on /ebook and /ebooks routes', () => {
    render(
      <MemoryRouter initialEntries={['/ebooks/chapter-1']}>
        <ScrollRestoration />
      </MemoryRouter>
    )
    expect(scrollToSpy).not.toHaveBeenCalled()
  })

  it('cancels pending rAF if unmounted before delayed anchor target resolves', () => {
    window.requestAnimationFrame = vi.fn().mockReturnValue(123)
    const { unmount } = render(
      <MemoryRouter initialEntries={['/lazy#section-2']}>
        <ScrollRestoration />
      </MemoryRouter>
    )
    unmount()
    expect(window.cancelAnimationFrame).toHaveBeenCalledWith(123)
  })
})
