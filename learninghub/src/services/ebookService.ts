import { fetchApi } from '../utils/api'
import type { EbookMetadata, EbookChapter } from '../types/ebook'

export const ebookService = {
  async getEbooks(params?: { category?: string; search?: string }): Promise<EbookMetadata[]> {
    const query = new URLSearchParams()
    if (params?.category && params.category !== 'All') query.set('category', params.category)
    if (params?.search) query.set('search', params.search)
    return (await fetchApi<{ data: EbookMetadata[] }>(`/ebooks${query.size ? `?${query}` : ''}`))
      .data
  },
  async getEbookById(id: string): Promise<EbookMetadata | null> {
    return (await fetchApi<{ data: EbookMetadata }>(`/ebooks/${encodeURIComponent(id)}`)).data
  },
  async getChapters(id: string): Promise<EbookChapter[]> {
    return (await fetchApi<{ data: EbookChapter[] }>(`/ebooks/${encodeURIComponent(id)}/chapters`))
      .data
  },
  async getChapter(ebookId: string, chapterId: string): Promise<EbookChapter | null> {
    return (await this.getChapters(ebookId)).find(c => c.id === chapterId) ?? null
  },
}
