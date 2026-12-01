// features/v2-calendar/golden-day.ts — FOMO 05 (Figma FOMO page note 05, plan slice 9). PURE
// On the calendar month, "วันทองของคุณอีก N วัน" when a day graded A+, A or A− falls within the next three days and
// no reminder is set on it. Paid members only (the page mounts the row only for them). Only days in the loaded
// month count: near a month's end the next month's days are not loaded, and the row stays away rather than guess.
import type { CalendarDay } from './types'

export const GOLDEN_GRADES: ReadonlySet<string> = new Set(['A+', 'A', 'A-'])
export const GOLDEN_WINDOW_DAYS = 3

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export type GoldenDay = { date: string; inDays: number }

/** the nearest golden day 1..3 days ahead with no reminder on it, or null */
export function nextGoldenDay(days: CalendarDay[] | null | undefined, todayISO: string | null | undefined, hasReminderFor: (date: string) => boolean): GoldenDay | null {
  if (!days?.length || !todayISO) return null
  const byDate = new Map(days.map((d) => [d.date, d]))
  for (let n = 1; n <= GOLDEN_WINDOW_DAYS; n++) {
    const date = addDays(todayISO, n)
    const day = byDate.get(date)
    if (day && !day.locked && GOLDEN_GRADES.has(day.grade) && !hasReminderFor(date)) return { date, inDays: n }
  }
  return null
}

export const goldenDayText = (n: number) => `วันทองของคุณอีก ${n} วัน`
export const GOLDEN_DAY_PILL = 'ตั้งเตือน'
