// lib/v2/renewal-clock.ts — where the renewal offer's per-member clock is kept (table renewal_offer_clock, 0049).
// One row per member per ending package: the first time the pop-up was shown. It is written once and never moved,
// so closing and reopening the pop-up cannot start the clock again.
import { sql } from 'drizzle-orm'
import { db as defaultDb } from '@/lib/db'

type Db = typeof defaultDb
const rowsOf = (r: unknown): Array<Record<string, unknown>> =>
  (Array.isArray(r) ? r : ((r as { rows?: unknown[] })?.rows ?? [])) as Array<Record<string, unknown>>

/** When this member was first shown the offer for the package ending on `expireAt` (YYYY-MM-DD), or null. */
export async function readClock(userId: string, expireAt: string, db: Db = defaultDb): Promise<Date | null> {
  const r: unknown = await db.execute(sql`
    SELECT started_at FROM renewal_offer_clock
     WHERE user_id = ${userId} AND package_expire_at = ${expireAt}::date
     LIMIT 1`)
  const v = rowsOf(r)[0]?.started_at
  const t = v instanceof Date ? v.getTime() : typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(t) ? new Date(t) : null
}

/** Start the clock if it has never started, and answer when it started. A second call changes nothing. */
export async function startClock(userId: string, expireAt: string, now: Date, db: Db = defaultDb): Promise<Date> {
  await db.execute(sql`
    INSERT INTO renewal_offer_clock (user_id, package_expire_at, started_at)
    VALUES (${userId}, ${expireAt}::date, ${now.toISOString()}::timestamptz)
    ON CONFLICT (user_id, package_expire_at) DO NOTHING`)
  return (await readClock(userId, expireAt, db)) ?? now
}
