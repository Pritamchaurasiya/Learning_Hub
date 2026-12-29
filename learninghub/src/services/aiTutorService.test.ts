import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getAccessToken: vi.fn(),
  getCsrfToken: vi.fn(),
  getSessionId: vi.fn(),
  initCsrfToken: vi.fn(),
}))

vi.mock('../utils/api', () => ({
  fetchApi: vi.fn(),
  getAccessToken: mocks.getAccessToken,
  getCsrfToken: mocks.getCsrfToken,
  getSessionId: mocks.getSessionId,
  initCsrfToken: mocks.initCsrfToken,
}))

import { aiTutorService } from './aiTutorService'

const fetchMock = vi.fn()

describe('AI Tutor stream cancellation during auth preflight', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getAccessToken.mockResolvedValue(null)
    mocks.getCsrfToken.mockReturnValue(null)
    mocks.getSessionId.mockReturnValue('test-session')
    mocks.initCsrfToken.mockResolvedValue('test-csrf')
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('does not start auth preflight when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()

    await expect(
      aiTutorService.sendMessageStream(
        { message: 'Explain recursion' },
        () => undefined,
        undefined,
        undefined,
        controller.signal
      )
    ).rejects.toMatchObject({ name: 'AbortError' })

    expect(mocks.getAccessToken).not.toHaveBeenCalled()
    expect(mocks.initCsrfToken).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns promptly when cancellation occurs during shared CSRF setup', async () => {
    let resolveCsrf: (token: string | null) => void = () => undefined
    mocks.initCsrfToken.mockImplementation(
      () =>
        new Promise(resolve => {
          resolveCsrf = resolve
        })
    )
    const controller = new AbortController()
    const pending = aiTutorService.sendMessageStream(
      { message: 'Explain recursion' },
      () => undefined,
      undefined,
      undefined,
      controller.signal
    )

    await vi.waitFor(() => expect(mocks.initCsrfToken).toHaveBeenCalledOnce())
    controller.abort()

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).not.toHaveBeenCalled()

    // The shared CSRF request may finish for other callers; this stream stays cancelled.
    resolveCsrf('test-csrf')
    await Promise.resolve()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
