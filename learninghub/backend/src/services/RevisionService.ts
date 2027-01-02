import { createHash } from 'node:crypto'
import { Prisma, type RevisionCard } from '@prisma/client'
import { prisma } from '../prismaClient'
import { AppError } from '../middleware/errorHandler'

export type CardType = 'MISTAKE' | 'FORMULA' | 'CONCEPT' | 'QUESTION'

export interface SpacedCard {
  id: string
  revision: number
  card_type: CardType
  front: string
  back: string
  explanation?: string
  topic: string
  subject: string
  difficulty: number
  interval_days: number
  ease_factor: number
  repetitions: number
  lapses: number
  stability: number
  last_quality: number
  retention_probability: number
  last_reviewed_at: string | null
  next_review_at: string
  created_at: string
}

export interface RetentionStats {
  mastery_rate: number
  forecast_7d: number[]
  average_retention: number
  total_cards: number
  due_today: number
  mastered_count: number
  learning_count: number
  new_count: number
  forecast_7_days: Array<{ day: string; count: number }>
  topic_breakdown: Array<{
    topic: string
    retention: number
    card_count: number
    total_cards: number
    mastered_cards: number
    mastery_percentage: number
    average_retention: number
  }>
}

export interface DailyDeckResponse {
  cards: SpacedCard[]
  stats: {
    total_cards: number
    total_due: number
    mastered_count: number
    learning_count: number
    new_count: number
    average_retention: number
  }
}

type CardInput = Pick<SpacedCard, 'front' | 'back'> &
  Partial<Pick<SpacedCard, 'topic' | 'subject' | 'explanation' | 'card_type'>>

function cardData(userId: string, input: CardInput) {
  const front = input.front.trim()
  const back = input.back.trim()
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([front, back]))
    .digest('hex')
  return {
    userId,
    fingerprint,
    front,
    back,
    explanation: input.explanation?.trim() || '',
    topic: input.topic?.trim() || 'General',
    subject: input.subject?.trim() || 'General',
    card_type: input.card_type ?? 'QUESTION',
  }
}

export class RevisionService {
  private toCard(row: RevisionCard): SpacedCard {
    const { userId: _userId, fingerprint: _fingerprint, ...fields } = row
    const card: SpacedCard = {
      ...fields,
      card_type: row.card_type as CardType,
      last_reviewed_at: row.last_reviewed_at?.toISOString() ?? null,
      next_review_at: row.next_review_at.toISOString(),
      created_at: row.created_at.toISOString(),
      retention_probability: 0,
    }
    card.retention_probability = this.computeRetention(card)
    return card
  }

  /**
   * Computes current retention probability according to the Ebbinghaus exponential decay:
   * R = exp(- delta_t / stability)
   */
  private computeRetention(card: Pick<SpacedCard, 'last_reviewed_at' | 'stability'>): number {
    if (!card.last_reviewed_at || card.stability <= 0) return 0.5
    const elapsedDays = Math.max(
      0,
      (Date.now() - new Date(card.last_reviewed_at).getTime()) / (86400 * 1000)
    )
    const r = Math.exp(-elapsedDays / card.stability)
    return Math.round(Math.min(0.99, Math.max(0.1, r)) * 100) / 100
  }

  /**
   * Fetches daily review deck, sorting cards due for active recall first.
   */
  async getDailyDeck(
    userId: string,
    filter?: { topic?: string; card_type?: string }
  ): Promise<DailyDeckResponse> {
    const rows = await prisma.revisionCard.findMany({
      where: { userId },
      orderBy: [{ next_review_at: 'asc' }, { id: 'asc' }],
      take: 2000,
    })
    const cards = rows.map(row => this.toCard(row))
    const topic = filter?.topic?.toLowerCase()
    const type = filter?.card_type?.toUpperCase()
    const filtered = cards.filter(
      card =>
        (!topic || topic === 'all' || card.topic.toLowerCase() === topic) &&
        (!type || type === 'ALL' || card.card_type === type)
    )

    // Sort: due cards first, then by lowest retention probability
    const now = new Date()
    filtered.sort((a, b) => {
      const aDue = !a.next_review_at || new Date(a.next_review_at) <= now
      const bDue = !b.next_review_at || new Date(b.next_review_at) <= now
      if (aDue && !bDue) return -1
      if (!aDue && bDue) return 1
      return a.retention_probability - b.retention_probability
    })

    const totalDue = cards.filter(
      c => !c.next_review_at || new Date(c.next_review_at) <= now
    ).length
    const masteredCount = cards.filter(c => c.repetitions >= 4).length
    const learningCount = cards.filter(c => c.repetitions > 0 && c.repetitions < 4).length
    const newCount = cards.filter(c => c.repetitions === 0).length

    const avgRetention =
      cards.length > 0
        ? Math.round(
            (cards.reduce((sum, c) => sum + c.retention_probability, 0) / cards.length) * 100
          ) / 100
        : 0

    return {
      cards: filtered,
      stats: {
        total_cards: cards.length,
        total_due: totalDue,
        mastered_count: masteredCount,
        learning_count: learningCount,
        new_count: newCount,
        average_retention: avgRetention,
      },
    }
  }

  /**
   * Applies SuperMemo SM-2+ algorithm following a review rating (1 to 5).
   */
  async recordReview(
    userId: string,
    cardId: string,
    quality: number,
    revision?: number
  ): Promise<{ card: SpacedCard }> {
    const row = await prisma.revisionCard.findFirst({ where: { id: cardId, userId } })
    if (!row) throw new AppError('Revision card not found', 404)
    if (revision !== undefined && revision !== row.revision)
      throw new AppError('This card was reviewed elsewhere. Refresh your deck.', 409)
    const card = this.toCard(row)
    const q = quality
    const now = new Date()

    if (q >= 3) {
      // Successful recall
      card.repetitions += 1
      if (card.repetitions === 1) {
        card.interval_days = 1
      } else if (card.repetitions === 2) {
        card.interval_days = 6
      } else {
        card.interval_days = Math.round(card.interval_days * card.ease_factor)
      }

      // Keep the interval in sync with the learner's preview for Easy.
      if (q === 5)
        card.interval_days =
          card.repetitions === 1
            ? 3
            : card.repetitions === 2
              ? 8
              : Math.max(1, Math.round(row.interval_days * row.ease_factor * 1.3))
      card.interval_days = Math.min(36500, Math.max(1, card.interval_days))
      // SM-2 Ease Factor formula
      const newEf = card.ease_factor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
      card.ease_factor = Math.round(Math.max(1.3, newEf) * 100) / 100
      card.stability = Math.round(Math.max(0.5, card.interval_days * 0.9) * 10) / 10
    } else {
      // Memory lapse / incorrect recall
      card.repetitions = 0
      card.interval_days = 1
      card.lapses += 1
      card.stability = 0.5
      card.ease_factor = Math.round(Math.max(1.3, card.ease_factor - 0.2) * 100) / 100
    }

    card.last_quality = q
    card.last_reviewed_at = now.toISOString()
    card.next_review_at = new Date(now.getTime() + card.interval_days * 86400 * 1000).toISOString()
    card.retention_probability = this.computeRetention(card)

    const saved = await prisma.revisionCard.updateMany({
      where: { id: cardId, userId, revision: row.revision },
      data: {
        revision: { increment: 1 },
        interval_days: card.interval_days,
        ease_factor: card.ease_factor,
        repetitions: card.repetitions,
        lapses: card.lapses,
        stability: card.stability,
        last_quality: q,
        last_reviewed_at: now,
        next_review_at: new Date(card.next_review_at),
      },
    })
    if (!saved.count)
      throw new AppError('This card was reviewed elsewhere. Refresh your deck.', 409)
    return { card: { ...card, revision: row.revision + 1 } }
  }

  async createCard(userId: string, input: CardInput): Promise<SpacedCard> {
    const data = cardData(userId, input)
    const row = await prisma.revisionCard.upsert({
      where: { userId_fingerprint: { userId, fingerprint: data.fingerprint } },
      create: data,
      update: { fingerprint: data.fingerprint },
    })
    return this.toCard(row)
  }

  async generateCards(
    userId: string,
    params: { source: 'mistakes' | 'bookmarks'; attemptId?: string; count?: number }
  ) {
    const mistakes = params.source === 'mistakes'
    const targetCount = Math.min(params.count ?? 500, 500)
    // A bookmark alone is not evidence the student has completed this assessment.
    const completedAttempt: Prisma.TestResultWhereInput = {
      userId,
      OR: [{ status: 'COMPLETED' }, { status: 'TIMEOUT', completedAt: { not: null } }],
      ...(params.attemptId ? { id: params.attemptId } : {}),
    }
    const completed: Prisma.TestAttemptAnswerWhereInput = {
      testResult: completedAttempt,
      ...(mistakes
        ? {
            isCorrect: false,
            OR: [{ selectedOptions: { isEmpty: false } }, { textAnswer: { not: '' } }],
          }
        : {
            OR: [
              { testResult: { adaptiveSummary: { equals: Prisma.DbNull } } },
              { isCorrect: { not: null } },
            ],
          }),
    }
    const pageSize = 500
    const maxScan = 2000
    const pending: ReturnType<typeof cardData>[] = []
    const seenFingerprints = new Set<string>()
    let existingFingerprints: Set<string> | null = null

    for (let skip = 0; skip < maxScan && pending.length < targetCount; skip += pageSize) {
      const questions = await prisma.question.findMany({
        where: {
          TestAttemptAnswer: { some: completed },
          ...(!mistakes ? { bookmarks: { some: { userId } } } : {}),
        },
        select: {
          text: true,
          tags: true,
          explanation: true,
          test: { select: { title: true } },
          options: {
            where: { isCorrect: true },
            select: { text: true },
            orderBy: { order: 'asc' },
          },
        },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
        ...(skip > 0 ? { skip } : {}),
        take: skip === 0 ? targetCount : pageSize,
      })

      if (questions.length === pageSize && existingFingerprints === null) {
        const existingRows = await prisma.revisionCard.findMany({
          where: { userId },
          select: { fingerprint: true },
        })
        existingFingerprints = new Set(existingRows.map(r => r.fingerprint))
      }

      for (const q of questions) {
        const back = q.options.map(o => o.text).join(' · ') || q.explanation
        if (!back?.trim()) continue
        const candidate = cardData(userId, {
          front: q.text,
          back,
          explanation: q.explanation ?? undefined,
          topic: q.tags[0],
          subject: q.test.title,
          card_type: mistakes ? 'MISTAKE' : 'QUESTION',
        })
        if (seenFingerprints.has(candidate.fingerprint)) continue
        if (existingFingerprints?.has(candidate.fingerprint)) continue
        seenFingerprints.add(candidate.fingerprint)
        pending.push(candidate)
        if (pending.length >= targetCount) break
      }

      if (questions.length < pageSize) break
    }

    const rows = pending.length
      ? await prisma.revisionCard.createManyAndReturn({ data: pending, skipDuplicates: true })
      : []
    return {
      created_count: rows.length,
      generated_count: rows.length,
      cards: rows.map(row => this.toCard(row)),
    }
  }

  /**
   * Calculates comprehensive retention analytics.
   */
  async getRetentionStats(userId: string): Promise<RetentionStats> {
    const rows = await prisma.revisionCard.findMany({
      where: { userId },
      orderBy: [{ next_review_at: 'asc' }, { id: 'asc' }],
      take: 5000,
      select: {
        topic: true,
        repetitions: true,
        next_review_at: true,
        last_reviewed_at: true,
        stability: true,
      },
    })
    const cards = rows.map(row => ({
      ...row,
      retention_probability: this.computeRetention({
        last_reviewed_at: row.last_reviewed_at?.toISOString() ?? null,
        stability: row.stability,
      }),
    }))
    const now = new Date()

    const dueToday = cards.filter(
      c => !c.next_review_at || new Date(c.next_review_at) <= now
    ).length
    const masteredCount = cards.filter(c => c.repetitions >= 4).length
    const learningCount = cards.filter(c => c.repetitions > 0 && c.repetitions < 4).length
    const newCount = cards.filter(c => c.repetitions === 0).length

    const avgRetention =
      cards.length > 0
        ? Math.round(
            (cards.reduce((sum, c) => sum + c.retention_probability, 0) / cards.length) * 100
          ) / 100
        : 0

    // Forecast next 7 days (UTC so server timezone never shifts day buckets)
    const forecast: Array<{ day: string; count: number }> = []
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const endOfTodayUtc = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      23,
      59,
      59,
      999
    )
    for (let d = 0; d < 7; d++) {
      const targetDate = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + d)
      )
      const dayName = dayNames[targetDate.getUTCDay()]
      const count = cards.filter(c => {
        if (!c.next_review_at) return d === 0
        const revDate = new Date(c.next_review_at)
        if (d === 0) return revDate.getTime() <= endOfTodayUtc
        return (
          revDate.getUTCDate() === targetDate.getUTCDate() &&
          revDate.getUTCMonth() === targetDate.getUTCMonth() &&
          revDate.getUTCFullYear() === targetDate.getUTCFullYear()
        )
      }).length
      forecast.push({
        day: d === 0 ? 'Today' : dayName,
        count,
      })
    }

    // Topic breakdown
    const topicMap = new Map<string, { totalR: number; count: number; mastered: number }>()
    for (const c of cards) {
      const entry = topicMap.get(c.topic) || { totalR: 0, count: 0, mastered: 0 }
      entry.totalR += c.retention_probability
      entry.count += 1
      if (c.repetitions >= 4) entry.mastered += 1
      topicMap.set(c.topic, entry)
    }

    const topicBreakdown = Array.from(topicMap.entries())
      .map(([topic, val]) => ({
        topic,
        retention: Math.round((val.totalR / val.count) * 100) / 100,
        card_count: val.count,
        total_cards: val.count,
        mastered_cards: val.mastered,
        mastery_percentage: Math.round((100 * val.mastered) / val.count),
        average_retention: Math.round((val.totalR / val.count) * 100) / 100,
      }))
      .sort((a, b) => b.card_count - a.card_count || a.topic.localeCompare(b.topic))

    return {
      average_retention: avgRetention,
      total_cards: cards.length,
      due_today: dueToday,
      mastered_count: masteredCount,
      learning_count: learningCount,
      new_count: newCount,
      mastery_rate: cards.length ? Math.round((100 * masteredCount) / cards.length) : 0,
      forecast_7d: forecast.map(entry => entry.count),
      forecast_7_days: forecast,
      topic_breakdown: topicBreakdown,
    }
  }
}

export const revisionService = new RevisionService()
