import { prisma } from '../../prismaClient'
import { revisionService } from '../../services/RevisionService'

describe('RevisionService (SuperMemo SM-2+ Spaced Repetition)', () => {
  const testUserId = 'test-revision-user-456'

  const row = {
    userId: testUserId,
    id: 'card-1',
    front: 'Recall',
    back: 'Answer',
    fingerprint: 'hash',
    topic: 'Algebra',
    subject: 'Mathematics',
    card_type: 'FORMULA',
    explanation: '',
    difficulty: 0.5,
    interval_days: 1,
    ease_factor: 2.5,
    repetitions: 0,
    lapses: 0,
    stability: 1,
    revision: 0,
    last_quality: 0,
    last_reviewed_at: null,
    created_at: new Date(),
    next_review_at: new Date(),
  }
  beforeEach(() => {
    jest.mocked(prisma.revisionCard.findMany).mockResolvedValue([row])
    jest.mocked(prisma.revisionCard.findFirst).mockResolvedValue(row)
    jest.mocked(prisma.revisionCard.updateMany).mockResolvedValue({ count: 1 })
  })

  it('returns an empty deck and zero forecast when no cards have been saved', async () => {
    jest.mocked(prisma.revisionCard.findMany).mockResolvedValue([])
    expect((await revisionService.getDailyDeck(testUserId)).cards).toEqual([])
    expect((await revisionService.getRetentionStats(testUserId)).forecast_7d).toEqual(
      Array(7).fill(0)
    )
  })

  it('rejects a version different from the row used to calculate the interval', async () => {
    jest.mocked(prisma.revisionCard.updateMany).mockClear()
    await expect(revisionService.recordReview(testUserId, row.id, 4, 1)).rejects.toThrow(
      'reviewed elsewhere'
    )
    expect(prisma.revisionCard.updateMany).not.toHaveBeenCalled()
  })

  it('rejects a review whose revision lost a concurrent write', async () => {
    jest.mocked(prisma.revisionCard.updateMany).mockResolvedValueOnce({ count: 0 })
    await expect(revisionService.recordReview(testUserId, row.id, 4, 0)).rejects.toThrow(
      'reviewed elsewhere'
    )
    expect(prisma.revisionCard.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: row.id, userId: testUserId, revision: 0 },
      })
    )
  })

  it('should fetch the daily deck with sorted due cards and retention stats', async () => {
    const deck = await revisionService.getDailyDeck(testUserId)

    expect(deck).toBeDefined()
    expect(deck.cards.length).toBeGreaterThan(0)
    expect(deck.stats.total_cards).toBeGreaterThan(0)
    expect(deck.stats.average_retention).toBeGreaterThan(0)
    expect(deck.stats.average_retention).toBeLessThanOrEqual(1.0)
  })

  it('should filter cards by topic or card_type', async () => {
    const filtered = await revisionService.getDailyDeck(testUserId, { card_type: 'FORMULA' })
    for (const card of filtered.cards) {
      expect(card.card_type).toBe('FORMULA')
    }
  })

  it('should correctly update SuperMemo SM-2 intervals and ease factors upon rating', async () => {
    const deck = await revisionService.getDailyDeck(testUserId)
    const cardId = deck.cards[0].id

    // Rate with high quality (5 = Easy)
    const result = await revisionService.recordReview(testUserId, cardId, 5)
    expect(result.card).toBeDefined()
    expect(result.card.repetitions).toBeGreaterThan(0)
    expect(result.card.last_quality).toBe(5)
    expect(result.card.ease_factor).toBeGreaterThanOrEqual(1.3)
    expect(result.card.next_review_at).toBeDefined()

    // Rate with lapse (1 = Again)
    const lapseResult = await revisionService.recordReview(testUserId, cardId, 1)
    expect(lapseResult.card.repetitions).toBe(0)
    expect(lapseResult.card.interval_days).toBe(1)
    expect(lapseResult.card.lapses).toBeGreaterThan(0)
    expect(lapseResult.card.stability).toBe(0.5)
  })

  it('should create a custom card and generate cards from mistakes', async () => {
    jest
      .mocked(prisma.revisionCard.upsert)
      .mockResolvedValue({ ...row, front: 'What is CAP Theorem?' })
    const custom = await revisionService.createCard(testUserId, {
      front: 'What is CAP Theorem?',
      back: 'Consistency, Availability, Partition Tolerance - pick any two in a distributed network partition.',
      topic: 'Distributed Systems',
      subject: 'Computer Science',
      card_type: 'CONCEPT',
    })

    expect(custom.id).toBeDefined()
    expect(custom.front).toContain('CAP Theorem')

    ;(prisma.question.findMany as jest.Mock).mockResolvedValue([
      { text: 'Q1', tags: [], test: { title: 'T' }, options: [{ text: 'A' }, { text: 'B' }] },
      { text: 'Q2', tags: [], test: { title: 'T' }, options: [{ text: 'C' }] },
    ])
    jest
      .mocked(prisma.revisionCard.createManyAndReturn)
      .mockResolvedValue([row, { ...row, id: 'card-2' }])
    const generated = await revisionService.generateCards(testUserId, {
      source: 'mistakes',
      count: 2,
    })
    expect(prisma.revisionCard.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        skipDuplicates: true,
        data: expect.arrayContaining([
          expect.objectContaining({
            userId: testUserId,
            front: 'Q1',
            back: 'A · B',
          }),
        ]),
      })
    )
    expect(generated.generated_count).toBe(2)
    expect(generated.cards.length).toBe(2)
  })

  it('should compute comprehensive retention statistics and 7-day forecast', async () => {
    const stats = await revisionService.getRetentionStats(testUserId)
    expect(stats.average_retention).toBeGreaterThan(0)
    expect(stats.forecast_7_days.length).toBe(7)
    expect(stats.topic_breakdown.length).toBeGreaterThan(0)
    expect(stats.topic_breakdown[0]).toEqual(
      expect.objectContaining({
        topic: 'Algebra',
        total_cards: 1,
        mastered_cards: 0,
        mastery_percentage: 0,
        average_retention: expect.any(Number),
      })
    )
  })

  it('guards TIMEOUT completion and ungraded adaptive bookmarks when generating cards', async () => {
    ;(prisma.question.findMany as jest.Mock).mockClear().mockResolvedValueOnce([])
    await revisionService.generateCards(testUserId, { source: 'bookmarks' })
    expect(prisma.question.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          bookmarks: { some: { userId: testUserId } },
          TestAttemptAnswer: {
            some: expect.objectContaining({
              testResult: expect.objectContaining({
                userId: testUserId,
                OR: [{ status: 'COMPLETED' }, { status: 'TIMEOUT', completedAt: { not: null } }],
              }),
              OR: expect.arrayContaining([{ isCorrect: { not: null } }]),
            }),
          },
        }),
      })
    )
  })

  it('pages past 500 questions and skips already-saved fingerprints', async () => {
    const firstPage = Array.from({ length: 500 }, (_, i) => ({
      text: `Q${i}`,
      tags: ['Algebra'],
      explanation: 'Exp',
      test: { title: 'T' },
      options: [{ text: `A${i}` }],
    }))
    const secondPage = [
      {
        text: 'Q500',
        tags: ['Algebra'],
        explanation: 'Exp',
        test: { title: 'T' },
        options: [{ text: 'A500' }],
      },
    ]
    const crypto = await import('node:crypto')
    const existing = firstPage.map(q => ({
      fingerprint: crypto
        .createHash('sha256')
        .update(JSON.stringify([q.text, q.options[0].text]))
        .digest('hex'),
    }))
    ;(prisma.question.findMany as jest.Mock)
      .mockResolvedValueOnce(firstPage)
      .mockResolvedValueOnce(secondPage)
    jest.mocked(prisma.revisionCard.findMany).mockResolvedValueOnce(existing as never)
    jest.mocked(prisma.revisionCard.createManyAndReturn).mockResolvedValueOnce([
      { ...row, id: 'card-500', front: 'Q500', back: 'A500' },
    ])

    const generated = await revisionService.generateCards(testUserId, { source: 'mistakes' })
    expect(prisma.question.findMany).toHaveBeenCalledTimes(2)
    expect(prisma.revisionCard.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ front: 'Q500', back: 'A500' })],
      })
    )
    expect(generated.created_count).toBe(1)
  })
})
