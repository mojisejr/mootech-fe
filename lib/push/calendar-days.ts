// lib/push/calendar-days.ts — the good-day and caution-day pushes (CIEL mumate-home-v3-001 slice 17).
// Figma noti-06 (55717:178757) "ปฏิทินดวง": วันดีของคุณ — เตือนล่วงหน้า 1 วัน ตอน 20:00 น. (ON by default) and
// วันที่ควรระวัง — เตือนเช้าวันนั้น ตอน 07:00 น. (OFF by default). The words are Figma noti-01's (55726:3541):
//   "พรุ่งนี้เป็นวันดีของคุณ 85%" · "พุธที่ 15 ก.ค. เหมาะกับการเจรจาและเซ็นสัญญา"
//   "วันนี้เป็นวันที่ควรระวัง 34%" · "เลี่ยงการตัดสินใจเรื่องเงินก้อนใหญ่"
// A good day is the calendar's golden day (A+ A A−, features/v2-calendar/golden-day); a caution day is the morning
// push's avoid day (a วันชงดิถี or a lowest facet under 40%, lib/push/avoid-day). The day is the member's own
// (man-vs-day on their saved birth). Anything unreadable sends nothing.
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { baziFetch } from '@/lib/bazi/fetch'
import { mergeEngineBirth } from '@/lib/bazi-bridge/engine-birth'
import { isBirthProfileComplete, toBaziInput, userRowToFeCalcInput, type UserBirthRow } from '@/lib/bazi-bridge/input'
import { GOLDEN_GRADES } from '@/features/v2-calendar/golden-day'
import { isAvoidDay } from './avoid-day'
import { bestWorstText } from '@/pages/api/home-fortune'
import type { PushPayload } from './payload'
import { dailyFortunePrefOn, resolveDailyReminderAccess } from '@/lib/v2/daily-fortune-reminder'

export type CalendarPushKind = 'good_day' | 'caution_day'
export const CALENDAR_PUSH_TIME: Record<CalendarPushKind, { hour: number; minute: number }> = {
  good_day: { hour: 20, minute: 0 },
  caution_day: { hour: 7, minute: 0 },
}
export const CALENDAR_PUSH_DEFAULTS = { goodDay: true, cautionDay: false } as const

const TH_WEEKDAY = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์']
const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']

/** '2026-07-15' → 'พุธที่ 15 ก.ค.' (Figma noti-01's form). '' for anything else. PURE */
export function thaiDayLabel(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return ''
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  if (Number.isNaN(d.getTime())) return ''
  return `${TH_WEEKDAY[d.getUTCDay()]}ที่ ${d.getUTCDate()} ${TH_MONTH[d.getUTCMonth()]}`
}

export function addDaysIso(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export type DayRead = {
  grade?: unknown
  overallPercent?: unknown
  dayClash?: unknown
  facets?: Array<{ percent?: unknown; label?: unknown }>
  summaryItems?: Array<{ key?: unknown; text?: unknown; label?: unknown }>
}

const pct = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null)

/** The good-day push for `date` (tomorrow), or null when that day is not golden or unreadable. PURE */
export function goodDayNotice(day: DayRead | null | undefined, date: string): PushPayload | null {
  if (!day || typeof day.grade !== 'string' || !GOLDEN_GRADES.has(day.grade)) return null
  const p = pct(day.overallPercent)
  if (p === null) return null
  const { best } = bestWorstText(day as never)
  const label = thaiDayLabel(date)
  const body = [label, best ? `เหมาะกับ${best}` : ''].filter(Boolean).join(' ')
  return { title: `พรุ่งนี้เป็นวันดีของคุณ ${p}%`, body, url: `/v2/calendar/${date}` }
}

/** The caution-day push for `date` (today), or null when it is not an avoid day or unreadable. PURE */
export function cautionDayNotice(day: DayRead | null | undefined, date: string): PushPayload | null {
  if (isAvoidDay(day as never) !== true) return null
  const p = pct(day?.overallPercent)
  if (p === null) return null
  const { worst } = bestWorstText(day as never)
  return { title: `วันนี้เป็นวันที่ควรระวัง ${p}%`, body: worst ? `เลี่ยง${worst}` : 'เปิดดูว่าควรเลี่ยงอะไร', url: `/v2/calendar/${date}` }
}

/**
 * What the caution push shows on the lock screen: a teaser only, never the percent or what to avoid (slice 10's
 * rule, kept for this push by the owner on 2026-12-03). The full words of `cautionDayNotice` still go to the
 * notification centre, which is inside the app. PURE
 */
export function cautionDayTeaser(notice: PushPayload): PushPayload {
  return { title: 'วันนี้เป็นวันที่ควรระวัง', body: 'แตะเพื่อดูว่าวันนี้ควรเลี่ยงอะไร', url: notice.url }
}

const rowsOf = (r: unknown): Record<string, unknown>[] =>
  (Array.isArray(r) ? r : (r as { rows?: Record<string, unknown>[] })?.rows ?? []) as Record<string, unknown>[]

/** The member's own day from the engine; null when there is no birth or the engine does not answer. */
export async function readMemberDay(userId: string, date: string): Promise<DayRead | null> {
  try {
    const row = rowsOf(await db.execute(sql`SELECT * FROM "user" WHERE user_id = ${userId} LIMIT 1`))[0] as UserBirthRow | undefined
    if (!row || !isBirthProfileComplete(row)) return null
    const merged = await mergeEngineBirth(userId, row)
    const { rawInput } = toBaziInput(userRowToFeCalcInput(merged))
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), 8000)
    try {
      const base = process.env.BAZI_BASE_URL || 'http://localhost:3000'
      const r = await baziFetch(`${base}/api/bazi/man-vs-day`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ person: rawInput, date }),
        signal: ac.signal,
      })
      return r.ok ? ((await r.json()) as DayRead) : null
    } finally {
      clearTimeout(timer)
    }
  } catch {
    return null
  }
}

/** Record what was sent, so the notification centre can list it. Best effort. */
export async function recordNotification(userId: string, kind: CalendarPushKind, p: PushPayload): Promise<void> {
  try {
    await db.execute(sql`
      INSERT INTO member_notification (user_id, kind, title, body, url) VALUES (${userId}, ${kind}, ${p.title}, ${p.body}, ${p.url})`)
  } catch {
    /* the push itself went out; the centre just misses this one */
  }
}

/**
 * Does the member's morning push (slice 10) already carry the avoid line today? A caution day is the same avoid
 * day, so the morning push says it whenever it goes out: the member has a reminder row, is entitled today and has
 * the daily switch on. Then the caution push would repeat it and is skipped (owner, 2026-12-03). Anything
 * unreadable counts as not covered, so the caution push still goes.
 */
export async function morningPushCoversCaution(userId: string, now: Date = new Date()): Promise<boolean> {
  try {
    const row = rowsOf(await db.execute(sql`SELECT 1 AS one FROM daily_fortune_reminder WHERE user_id = ${userId} LIMIT 1`))[0]
    if (!row) return false
    if (!(await resolveDailyReminderAccess(userId, now)).allowed) return false
    return (await dailyFortunePrefOn(userId)) === true
  } catch {
    return false
  }
}
