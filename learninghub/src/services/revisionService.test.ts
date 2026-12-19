import { describe, it, expect, vi } from 'vitest'
import { fetchApi } from '../utils/api'
import { revisionService } from './revisionService'
import type { SpacedCard } from '../types/revision'

vi.mock('../utils/api', () => ({ fetchApi: vi.fn() }))

describe('revisionService', () => {
  const sampleCard: SpacedCard = {
    id: 'test-card-1',
    card_type: 'QUESTION',
    front: 'Solve for x: 2x + 4 = 10',
    back: 'x = 3',
    explanation: '2x = 6 => x = 3',
    topic: 'Algebra',
    subject: 'Math',
    difficulty: 0.1,
    interval_days: 1,
    ease_factor: 2.5,
    repetitions: 0,
    lapses: 0,
    stability: 1.0,
    last_quality: 0,
    retention_probability: 1.0,
    last_reviewed_at: null,
    next_review_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  }

  it('calculates 4-tier SM-2 review previews correctly', () => {
    const previews = revisionService.calculateReviewPreviews(sampleCard)
    expect(previews).toHaveLength(4)
    expect(previews[0].label).toBe('Again')
    expect(previews[0].intervalDays).toBe(1)
    expect(previews[1].label).toBe('Hard')
    expect(previews[2].label).toBe('Good')
    expect(previews[3].label).toBe('Easy')
    expect(previews[3].intervalDays).toBeGreaterThanOrEqual(previews[2].intervalDays)
  })

  it('calculates higher intervals for seasoned cards with multiple repetitions', () => {
    const seasonedCard: SpacedCard = {
      ...sampleCard,
      repetitions: 3,
      interval_days: 10,
      ease_factor: 2.5,
    }
    const previews = revisionService.calculateReviewPreviews(seasonedCard)
    const again = previews.find(p => p.label === 'Again')!
    const good = previews.find(p => p.label === 'Good')!
    const easy = previews.find(p => p.label === 'Easy')!

    expect(again.intervalDays).toBe(1)
    expect(good.intervalDays).toBe(25) // 10 * 2.5
    expect(easy.intervalDays).toBeGreaterThan(good.intervalDays)
  })

  it('fetches daily deck with cards and stats', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({
      data: { cards: [sampleCard], stats: { total_cards: 1 } },
    })
    const deck = await revisionService.getDailyDeck()
    expect(fetchApi).toHaveBeenCalledWith('/revision/deck', { bypassCache: true })
    expect(deck).toBeDefined()
    expect(deck.cards.length).toBeGreaterThan(0)
    expect(deck.stats.total_cards).toBeGreaterThan(0)
  })

  it('submits review and updates card parameters', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({
      data: { card: { ...sampleCard, last_quality: 4, revision: 4 } },
    })
    const result = await revisionService.submitReview('test-card-1', 4, 3)
    expect(fetchApi).toHaveBeenCalledWith('/revision/review', {
      method: 'POST',
      body: JSON.stringify({ card_id: 'test-card-1', quality: 4, revision: 3 }),
    })
    expect(result).toBeDefined()
    expect(result.card).toBeDefined()
    expect(result.card.last_quality).toBe(4)
  })

  it('fetches retention statistics with topic breakdown', async () => {
    vi.mocked(fetchApi).mockResolvedValueOnce({
      data: { total_cards: 1, forecast_7d: [1, 0, 0, 0, 0, 0, 0], topic_breakdown: [] },
    })
    const stats = await revisionService.getRetentionStats()
    expect(fetchApi).toHaveBeenCalledWith('/revision/stats', { bypassCache: true })
    expect(stats.total_cards).toBeGreaterThan(0)
    expect(Array.isArray(stats.forecast_7d)).toBe(true)
    expect(Array.isArray(stats.topic_breakdown)).toBe(true)
  })

  it('surfaces failed imports and does not replace the deck with sample cards', async () => {
    vi.mocked(fetchApi).mockRejectedValue(new Error('offline'))
    await expect(revisionService.generateFromAttempt('abc')).rejects.toThrow('offline')
    await expect(revisionService.getDailyDeck()).rejects.toThrow('offline')
  })
})
