import { createHmac } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from './db'

export const reservation = z.union([
  z.strictObject({ units: z.number().int().min(20).max(80) }),
  z.strictObject({ depth: z.literal('deep'), units: z.number().int().min(100).max(360) }),
])
class Exhausted extends Error {}
export async function reserve(subject: string, units: number) {
  const day = new Date().toISOString().slice(0, 10)
  const bucket = createHmac('sha256', process.env.JWT_SECRET!)
    .update('coach:' + day + ':' + subject)
    .digest('hex')
  try {
    await db.transaction(async (tx) => {
      for (const [scope, cap] of [
        [bucket, 720],
        ['shared', 7600],
      ] as const) {
        const { rowCount } = await tx.execute(sql`INSERT INTO tutor_ai_usage(day,scope,units)
         VALUES(${day},${scope},${units})
         ON CONFLICT(day,scope) DO UPDATE SET units=tutor_ai_usage.units + EXCLUDED.units
         WHERE tutor_ai_usage.units + EXCLUDED.units <= ${cap} RETURNING units`)
        if (!rowCount) throw new Exhausted()
      }
    })
    return true
  } catch (e) {
    if (e instanceof Exhausted) return false
    throw e
  }
}
