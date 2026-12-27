import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchApi } from '../utils/api'
import { DEMO_EBOOKS, ebookService } from './ebookService'

vi.mock('../utils/api', () => ({
  fetchApi: vi.fn(),
}))

describe('ebook catalog fallback boundaries', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  it('treats an empty production catalog as authoritative', async () => {
    vi.stubEnv('DEV', false)
    vi.mocked(fetchApi).mockResolvedValue({ status: 'success', data: [] } as never)

    await expect(ebookService.getEbooks()).resolves.toEqual([])
  })

  it('surfaces production catalog API failures instead of inventing books', async () => {
    vi.stubEnv('DEV', false)
    vi.mocked(fetchApi).mockRejectedValue(new Error('API unavailable'))

    await expect(ebookService.getEbooks()).rejects.toThrow('API unavailable')
  })

  it('keeps the curated fallback available during local development', async () => {
    vi.stubEnv('DEV', true)
    vi.mocked(fetchApi).mockRejectedValue(new Error('local API unavailable'))

    await expect(ebookService.getEbooks()).resolves.toEqual(DEMO_EBOOKS)
  })

  it('does not open a demo ebook when a production detail request fails', async () => {
    vi.stubEnv('DEV', false)
    vi.mocked(fetchApi).mockRejectedValue(new Error('not found'))

    await expect(ebookService.getEbookById('ebook-dsa-handbook')).rejects.toThrow('not found')
  })

  it('does not return demo chapters when a production chapter request fails', async () => {
    vi.stubEnv('DEV', false)
    vi.mocked(fetchApi).mockRejectedValue(new Error('API unavailable'))

    await expect(ebookService.getChapters('ebook-dsa-handbook')).rejects.toThrow('API unavailable')
  })
})
