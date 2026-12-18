import { sql } from 'drizzle-orm'
import { db, Rejected } from './db'
import { order, signAttempt, readAttempt } from './auth'
import { bank } from './questions'
import { schedule, initial, type Memory } from '../lib/scheduler'
import type { Grade, Challenge, Plan } from '../lib/contracts'
import { lessons } from '../lib/catalog'
type Card = Memory & { revision: number; due: boolean }
export async function practice(sub: string, lesson: string): Promise<Challenge> {
  const {
    rows: [card],
  } = await db.execute<Card>(
    sql`SELECT revision,difficulty,due_at<=now() as due FROM tutor_cards WHERE subject=${sub} AND lesson=${lesson}`,
  )
  if (card && !card.due) throw new Rejected('Review already scheduled. Try another lesson.', 409)
  const difficulty = card?.difficulty ?? initial.difficulty
  const { attempt, expiresAt, jti } = await signAttempt(
    sub,
    lesson,
    card?.revision ?? 0,
    difficulty,
  )
  const [prompt, choices, hint] = bank[lesson][difficulty]
  return {
    prompt,
    choices: order(jti).map((i) => choices[i]),
    hint,
    attempt,
    expiresAt,
    difficulty,
  }
}
export async function answer(sub: string, token: string, choice: number): Promise<Grade> {
  const { lesson, jti, revision, started, difficulty } = await readAttempt(sub, token)
  const elapsed = Date.now() - started
  if (elapsed < 300) throw new Rejected('Read the question before submitting.', 400)
  return db.transaction(async (tx) => {
    // Serialise only this student's lesson. Even the first two submissions contend on one row.
    await tx.execute(
      sql`INSERT INTO tutor_cards(subject,lesson) VALUES(${sub},${lesson}) ON CONFLICT DO NOTHING`,
    )
    const {
      rows: [card],
    } = await tx.execute<Card>(
      sql`SELECT *,due_at<=now() as due FROM tutor_cards WHERE subject=${sub} AND lesson=${lesson} FOR UPDATE`,
    )
    if (!card.due || card.revision !== revision || card.difficulty !== difficulty) {
      const {
        rows: [event],
      } = await tx.execute<{ choice: number; result: Grade }>(
        sql`SELECT choice,result FROM tutor_events WHERE subject=${sub} AND attempt=${jti}`,
      )
      if (event?.choice === choice) return event.result
      throw new Rejected('Already graded. Refresh your plan.', 409)
    }
    const [, choices, , solution] = bank[lesson][difficulty]
    const correct = order(jti)[choice] === 0
    const next = schedule(card, correct, elapsed)
    const dueAt = new Date(Date.now() + next.delay).toISOString()
    const grade = { correct, solution, answer: choices[0], difficulty: next.difficulty, dueAt }
    await tx.execute(sql`UPDATE tutor_cards SET revision=revision+1,due_at=${dueAt},ease=${next.ease},repetitions=${next.repetitions},
    interval_days=${next.interval_days},difficulty=${next.difficulty} WHERE subject=${sub} AND lesson=${lesson}`)
    await tx.execute(sql`INSERT INTO tutor_events(attempt,subject,lesson,revision,choice,correct,elapsed_ms,result)
    VALUES(${jti},${sub},${lesson},${revision},${choice},${correct},${elapsed},${JSON.stringify(grade)}::jsonb)`)
    if (!process.env.TUTOR_QUEUE_URL) {
      await tx.execute(sql`INSERT INTO tutor_days(subject,day,correct,answered) VALUES(${sub},(now() AT TIME ZONE 'UTC')::date,${Number(correct)},1)
      ON CONFLICT(subject,day) DO UPDATE SET correct=tutor_days.correct+EXCLUDED.correct,answered=tutor_days.answered+1`)
      await tx.execute(sql`UPDATE tutor_events SET synced_at=now() WHERE attempt=${jti}`)
    }
    return grade
  })
}
export async function plan(sub: string): Promise<Plan> {
  const {
    rows: [p],
  } = await db.execute<Plan>(sql`WITH days AS (
 SELECT day,sum(answered)::int AS answered,sum(correct)::int AS correct FROM (
 SELECT day,answered,correct FROM tutor_days WHERE subject=${sub}
 UNION ALL SELECT (created_at AT TIME ZONE 'UTC')::date,1,correct::int FROM tutor_events WHERE subject=${sub} AND synced_at IS NULL
 ) activity GROUP BY day
 ), numbered AS (SELECT *,max(day) OVER () AS latest,row_number() OVER(ORDER BY day DESC)::int AS n FROM days),
 recent AS (SELECT d.embedding FROM tutor_cards c JOIN tutor_documents d ON d.id=c.lesson WHERE c.subject=${sub} ORDER BY c.due_at LIMIT 1)
 SELECT coalesce(sum(answered),0)::int AS answered,coalesce(sum(correct),0)::int AS correct,
 count(*) FILTER(WHERE latest>=(now() AT TIME ZONE 'UTC')::date-1 AND latest-day=n-1)::int AS streak,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('lesson',lesson,'revision',revision,'difficulty',difficulty,'dueAt',due_at) ORDER BY due_at),'[]') FROM tutor_cards WHERE subject=${sub}) AS cards,
 (SELECT d.id FROM tutor_documents d LEFT JOIN tutor_cards c ON c.lesson=d.id AND c.subject=${sub}
 ORDER BY CASE WHEN c.due_at<=now() THEN 0 WHEN c.lesson IS NULL THEN 1 ELSE 2 END,c.due_at,
 d.embedding <=> (SELECT embedding FROM recent),d.id=${lessons[0].id} DESC,d.id LIMIT 1) AS suggested FROM numbered`)
  return p
}
