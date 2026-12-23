import { sql } from 'drizzle-orm'
import { db } from './db'
import { createHash } from 'node:crypto'
import type { Redis as RedisClient } from 'ioredis'
export async function project(attempt: string, redis: RedisClient) {
  const {
    rows: [event],
  } = await db.execute<{ subject: string; day: string }>(
    sql`SELECT subject,to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day FROM tutor_events WHERE attempt=${attempt} AND synced_at IS NULL`,
  )
  if (!event) return
  const actor = createHash('sha256').update(event.subject).digest('hex')
  const dayNumber = Math.floor(Date.parse(event.day) / 86400000)
  const users = 'lh:reach:' + event.day
  const active = 'lh:active:' + actor + ':' + Math.floor(dayNumber / 366)
  await redis.pfadd(users, actor)
  await redis.expire(users, 400 * 86400)
  await redis.setbit(active, dayNumber % 366, 1)
  await redis.expire(active, 740 * 86400)
  // Replaying Redis projections is safe. A single SQL statement gates the exact counters.
  await db.execute(sql`WITH applied AS (
 UPDATE tutor_events SET synced_at=now() WHERE attempt=${attempt} AND synced_at IS NULL
 RETURNING subject,(created_at AT TIME ZONE 'UTC')::date AS day,correct::int AS score)
 INSERT INTO tutor_days(subject,day,correct,answered) SELECT subject,day,score,1 FROM applied
 ON CONFLICT(subject,day) DO UPDATE SET answered=tutor_days.answered+1,correct=tutor_days.correct+EXCLUDED.correct`)
}
