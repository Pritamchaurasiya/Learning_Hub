import { fetchApi } from '../utils/api'
import type {
  DailyDeckResponse,
  SpacedCard,
  RetentionStats,
  ReviewPreview,
  CardType,
} from '../types/revision'

async function request<T>(path: string, body?: object) {
  const response = await fetchApi<{ data: T }>(
    `/revision/${path}`,
    body ? { method: 'POST', body: JSON.stringify(body) } : { bypassCache: true }
  )
  if (response?.data == null) throw new Error('Revision service returned no data')
  return response.data
}

interface ImportedCards {
  created_count: number
  cards: SpacedCard[]
}

export const revisionService = {
  async getDailyDeck(topic?: string, cardType?: string, limit?: number) {
    const params = new URLSearchParams()
    if (topic && topic !== 'All') params.append('topic', topic)
    if (cardType && cardType !== 'All') params.append('card_type', cardType)
    const query = params.toString()
    const result = await request<DailyDeckResponse>(query ? `deck?${query}` : 'deck')
    if (!Array.isArray(result.cards)) throw new Error('Invalid deck response')
    return limit && limit > 0 ? { ...result, cards: result.cards.slice(0, limit) } : result
  },

  submitReview(cardId: string, quality: number, revision?: number) {
    return request<{ card: SpacedCard }>('review', { card_id: cardId, quality, revision })
  },

  createCustomCard(data: {
    front: string
    back: string
    explanation?: string
    topic?: string
    subject?: string
    card_type?: CardType
  }) {
    return request<SpacedCard>('deck', data)
  },

  generateFromAttempt(attemptId: string) {
    return request<ImportedCards>('generate', { source: 'mistakes', attempt_id: attemptId })
  },

  generateFromBookmarks() {
    return request<ImportedCards>('generate', { source: 'bookmarks' })
  },

  getRetentionStats() {
    return request<RetentionStats>('stats')
  },

  /**
   * Predict the next review interval for each grade option (Again, Hard, Good, Easy)
   * to display live previews on the review grading buttons.
   */
  calculateReviewPreviews(card: SpacedCard): ReviewPreview[] {
    const ef = card.ease_factor || 2.5
    const reps = card.repetitions || 0
    const prevInt = card.interval_days || 1

    // Again (Quality 1): resets to 1 day
    const againDays = 1

    // Hard (Quality 2) resets the interval to one day.
    const hardDays = 1

    // Good (Quality 4): SM-2 standard
    const goodDays = Math.min(
      36500,
      reps === 0 ? 1 : reps === 1 ? 6 : Math.max(1, Math.round(prevInt * ef))
    )

    // Easy (Quality 5): Accelerated interval
    const easyDays = Math.min(
      36500,
      reps === 0 ? 3 : reps === 1 ? 8 : Math.max(1, Math.round(prevInt * ef * 1.3))
    )

    return [
      {
        grade: 1,
        label: 'Again',
        sublabel: `${againDays}d`,
        intervalDays: againDays,
        color: 'text-rose-500 border-rose-500/30 hover:bg-rose-500/10',
      },
      {
        grade: 2,
        label: 'Hard',
        sublabel: `${hardDays}d`,
        intervalDays: hardDays,
        color: 'text-amber-500 border-amber-500/30 hover:bg-amber-500/10',
      },
      {
        grade: 4,
        label: 'Good',
        sublabel: `${goodDays}d`,
        intervalDays: goodDays,
        color: 'text-emerald-500 border-emerald-500/30 hover:bg-emerald-500/10',
      },
      {
        grade: 5,
        label: 'Easy',
        sublabel: `${easyDays}d`,
        intervalDays: easyDays,
        color: 'text-sky-500 border-sky-500/30 hover:bg-sky-500/10',
      },
    ]
  },
}
