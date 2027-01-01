import { describe, it, expect, afterEach, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { render } from '../test/test-utils'
import HomePage from './HomePage'

describe('HomePage Component', () => {
  it('renders landing page sections properly', async () => {
    render(<HomePage />)

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    })
  })
})

describe('public lesson directory', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows all starter lessons before the request completes, then uses only live titles', async () => {
    let finish!: (response: Response) => void
    const request = new Promise<Response>(resolve => {
      finish = resolve
    })
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(request))
    render(<HomePage />)
    expect(document.querySelectorAll('.lh-lessons a')).toHaveLength(9)
    expect(screen.getByText('Bulk density and pore space')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/study\/catalog$/),
      expect.objectContaining({ credentials: 'omit' })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Degrees' }))
    expect(document.querySelectorAll('.lh-lessons a')).toHaveLength(2)
    finish(
      Response.json({
        data: [{ slug: 'bca', name: 'BCA', lesson: { id: 'cpu 2', title: 'New CPU lesson' } }],
      })
    )
    expect((await screen.findByText('New CPU lesson')).closest('a')).toHaveAttribute(
      'href',
      '/library?lesson=cpu%202'
    )
    expect(document.querySelectorAll('.lh-lessons a')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Degrees' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps the directory on a broken refresh and accepts a valid empty replacement', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ data: [{ lesson: null }] }))
        .mockResolvedValueOnce(Response.json({ data: [] }))
    )
    render(<HomePage />)
    const retry = await screen.findByRole('button', { name: 'Try again' })
    expect(document.querySelectorAll('.lh-lessons a')).toHaveLength(9)
    fireEvent.click(retry)
    expect(await screen.findByText(/No lessons available/)).toBeInTheDocument()
    expect(document.querySelectorAll('.lh-lessons a')).toHaveLength(0)
  })

  it('uses view transitions only on unmodified left-clicks and preserves native anchor href for modifier clicks', () => {
    const startViewTransition = vi.fn((cb: () => void) => {
      cb()
      return { finished: Promise.resolve() }
    })
    const doc = document as unknown as Omit<Document, 'startViewTransition'> & {
      startViewTransition?: unknown
    }
    doc.startViewTransition = startViewTransition

    try {
      render(<HomePage />)
      const firstCard = document.querySelector('.lh-lessons a') as HTMLAnchorElement
      expect(firstCard).toHaveAttribute('href', expect.stringMatching(/^\/library\?lesson=/))

      // Ctrl/Meta click should NOT intercept with startViewTransition
      const ctrlAllowed = fireEvent.click(firstCard, { ctrlKey: true, button: 0 })
      expect(ctrlAllowed).toBe(true)
      expect(startViewTransition).not.toHaveBeenCalled()

      const metaAllowed = fireEvent.click(firstCard, { metaKey: true, button: 0 })
      expect(metaAllowed).toBe(true)
      expect(startViewTransition).not.toHaveBeenCalled()

      // Plain left-click triggers startViewTransition
      const plainAllowed = fireEvent.click(firstCard, { button: 0 })
      expect(plainAllowed).toBe(false)
      expect(startViewTransition).toHaveBeenCalledTimes(1)
    } finally {
      delete doc.startViewTransition
    }
  })
})
