// lib/push/avoid-day.ts — FOMO 10 (Figma FOMO page note 10, plan slice 10, revision 1.2).
// The daily fortune push says "วันนี้มี 1 เรื่องที่คุณไม่ควรทำเด็ดขาด" only on a day with something to avoid. The
// engine names a lowest facet every day, so that alone does not count. The owner's line: a วันชงดิถี, or a lowest
// facet under 40%, the calendar's ระวัง zone. The day is the member's own (man-vs-day on their saved birth, the
// same source the calendar reads). Anything unreadable answers null, and the push keeps today's message.
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { baziFetch } from '@/lib/bazi/fetch'
import { mergeEngineBirth } from '@/lib/bazi-bridge/engine-birth'
import { isBirthProfileComplete, toBaziInput, userRowToFeCalcInput, type UserBirthRow } from '@/lib/bazi-bridge/input'

export const AVOID_FACET_BELOW = 40
const TIMEOUT_MS = 8000

type DayLike = { dayClash?: unknown; facets?: Array<{ percent?: unknown }> } | null | undefined

/** PURE — true on a clash day or a lowest facet under 40%; null when the day carries no scored facet. */
export function isAvoidDay(day: DayLike): boolean | null {
  if (!day || typeof day !== 'object') return null
  if (day.dayClash === true) return true
  const scored = (Array.isArray(day.facets) ? day.facets : [])
    .map((f) => f?.percent)
    .filter((p): p is number => typeof p === 'number' && Number.isFinite(p))
  if (!scored.length) return null
  return Math.min(...scored) < AVOID_FACET_BELOW
}

const rowsOf = (r: unknown): Record<string, unknown>[] =>
  (Array.isArray(r) ? r : (r as { rows?: Record<string, unknown>[] })?.rows ?? []) as Record<string, unknown>[]

/** The member's day `date` (YYYY-MM-DD, Bangkok) from the engine; null = no birth, engine down, or no facets. */
export async function avoidDayFor(userId: string, date: string): Promise<boolean | null> {
  try {
    const row = rowsOf(await db.execute(sql`SELECT * FROM "user" WHERE user_id = ${userId} LIMIT 1`))[0] as UserBirthRow | undefined
    if (!row || !isBirthProfileComplete(row)) return null
    const merged = await mergeEngineBirth(userId, row)
    const { rawInput } = toBaziInput(userRowToFeCalcInput(merged))
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), TIMEOUT_MS)
    try {
      const base = process.env.BAZI_BASE_URL || 'http://localhost:3000'
      const r = await baziFetch(`${base}/api/bazi/man-vs-day`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ person: rawInput, date }),
        signal: ac.signal,
      })
      if (!r.ok) return null
      return isAvoidDay((await r.json()) as DayLike)
    } finally {
      clearTimeout(timer)
    }
  } catch {
    return null
  }
}
