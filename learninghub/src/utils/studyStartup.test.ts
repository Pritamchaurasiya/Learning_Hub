import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('lets first study reads survive a slow startup but keeps the normal timeout once ready', async () => {
  const { fetchApi } = await import('./api')
  vi.useFakeTimers()
  const signals: AbortSignal[] = []
  const request = vi.fn((_url: string, init: RequestInit) => {
    signals.push(init.signal as AbortSignal)
    return new Promise<Response>((resolve, reject) => {
      init.signal?.addEventListener('abort', () =>
        reject(new DOMException('Aborted', 'AbortError'))
      )
      setTimeout(() => resolve(new Response(JSON.stringify({ data: [] }), { status: 200 })), 56000)
    })
  })
  vi.stubGlobal('fetch', request)
  const paths = [
    '/ebooks/b/chapters',
    '/ebooks/b/progress',
    '/courses?limit=12',
    '/ai/tutor/review-queue',
    '/updates',
    '/tests',
  ]
  const startup = Promise.all(paths.map(path => fetchApi(path, { bypassCache: true })))
  await vi.advanceTimersByTimeAsync(31000)
  expect(signals).toHaveLength(paths.length)
  expect(signals.some(signal => signal.aborted)).toBe(false)
  await vi.advanceTimersByTimeAsync(25000)
  await expect(startup).resolves.toHaveLength(paths.length)
  const next = fetchApi('/courses?limit=12', { bypassCache: true })
  await Promise.all([expect(next).rejects.toThrow('Aborted'), vi.advanceTimersByTimeAsync(30000)])
  expect(signals.slice(-1)[0].aborted).toBe(true)
  expect(request).toHaveBeenCalledTimes(paths.length + 1)
})

it('still cancels a first chapter request immediately when a reader leaves', async () => {
  const { ebookService } = await import('../services/ebookService')
  const controller = new AbortController()
  const fetcher = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError'))
        )
      })
  )
  vi.stubGlobal('fetch', fetcher)
  const chapters = ebookService.getChapters('ebook-dsa-handbook', controller.signal)
  controller.abort()
  await expect(chapters).rejects.toThrow('Aborted')
  expect(fetcher.mock.calls[0][1].signal?.aborted).toBe(true)
  expect(fetcher).toHaveBeenCalledOnce()
})
