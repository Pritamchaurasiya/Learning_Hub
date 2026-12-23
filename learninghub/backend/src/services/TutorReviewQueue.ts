import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { prisma } from '../prismaClient'

const reviewCard = z
  .object({
    id: z.string().uuid(),
    quiz: z
      .object({
        prompt: z.string().min(1).max(450),
        choices: z.array(z.string().min(1).max(160)).length(4),
        correct: z.number().int().min(0).max(3),
        hint: z.string().max(250),
        why: z.string().max(600),
      })
      .strict(),
    due: z.number().int().nonnegative().max(8640000000000000),
    step: z.number().int().min(0).max(4),
  })
  .strict()

export const reviewQueueUpdate = z
  .object({
    revision: z.number().int().min(0).max(2147483646),
    cards: z
      .array(reviewCard)
      .max(100)
      .refine(cards => new Set(cards.map(c => c.id)).size === cards.length, 'Duplicate card IDs'),
  })
  .strict()

export async function readReviewQueue(userId: string) {
  const row = await prisma.tutorReviewQueue.findUnique({ where: { userId } })
  if (!row) return { revision: 0, cards: [] }
  return reviewQueueUpdate.parse({ revision: row.revision, cards: row.cards })
}

export async function updateReviewQueue(userId: string, input: z.infer<typeof reviewQueueUpdate>) {
  const { revision, cards } = reviewQueueUpdate.parse(input)
  const data = { revision: revision + 1, cards: cards as Prisma.InputJsonValue }
  if (revision === 0) {
    const result = await prisma.tutorReviewQueue.createMany({
      data: [{ userId, ...data }],
      skipDuplicates: true,
    })
    if (!result.count) return undefined
  } else {
    const result = await prisma.tutorReviewQueue.updateMany({ where: { userId, revision }, data })
    if (!result.count) return undefined
  }
  return { revision: revision + 1, cards }
}
