// features/v2-home/fortune-week.ts — the seven-day strip on home's fortune card (Home v3 slice 5). PURE
// Figma "Mumate app V3" 55755:958 tile-days.
//
// • The seven days are today and the next six: the window the calendar already opens to free members
//   (lib/v2/entitlement.ts FREE_CALENDAR_WINDOW_DAYS, 2026-10-20). Every member sees all seven — owner,
//   2026-11-30: "เปิดครบทุกคน". Paid members could see more, but the strip is the same for everyone.
// • A day's dot colour and grade come from the calendar's month data; a day's card from its day data.
//   Both are read through the calendar's own routes, whose server gates decide what each member receives.
import { freeWindowDates } from '@/lib/v2/entitlement'
import type { CalendarDay } from '@/lib/v2-calendar/month'
import type { DayDetail } from '@/lib/v2-calendar/day-detail'

export type WeekDay = {
  date: string
  dayOfMonth: number
  /** อา จ อ พ พฤ ศ ส */
  weekday: string
  grade: string | null
  percent: number | null
}

const WEEKDAY_TH = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส']
const MONTH_TH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/** today ('YYYY-MM-DD', Bangkok) → the seven ISO dates of the strip; [] for a malformed date. */
export function weekDates(today: string): string[] {
  return ISO.test(today) ? freeWindowDates(today) : []
}

/** the 'YYYY-MM' months those dates cover, in order (one, or two at a month end). */
export function monthsOf(dates: readonly string[]): { year: number; month: number }[] {
  const out: { year: number; month: number }[] = []
  for (const d of dates) {
    const m = ISO.exec(d)
    if (!m) continue
    const year = Number(m[1])
    const month = Number(m[2])
    if (!out.some((x) => x.year === year && x.month === month)) out.push({ year, month })
  }
  return out
}

export function weekdayTh(date: string): string {
  const m = ISO.exec(date)
  if (!m) return ''
  return WEEKDAY_TH[new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()]
}

/** "2026-11-30" → "พฤศจิกายน 2569" (the design's month-only header); '' for a malformed date. */
export function thaiMonthYear(date: string): string {
  const m = ISO.exec(date)
  if (!m) return ''
  return `${MONTH_TH[Number(m[2]) - 1]} ${Number(m[1]) + 543}`
}

/** the strip's seven days from the month days the calendar served. A day the month did not carry, or
 *  carried locked, keeps its number and weekday with no grade — its dot is drawn neutral. */
export function buildWeek(dates: readonly string[], monthDays: readonly CalendarDay[]): WeekDay[] {
  return dates.map((date) => {
    const d = monthDays.find((x) => x?.date === date)
    const open = d && !d.locked
    return {
      date,
      dayOfMonth: Number(date.slice(8, 10)),
      weekday: weekdayTh(date),
      grade: open && typeof d.grade === 'string' && d.grade.trim() ? d.grade.trim() : null,
      percent: open && typeof d.overallPercent === 'number' ? d.overallPercent : null,
    }
  })
}

export type DayCard = {
  grade: string
  percent: number
  verdict: 'good' | 'neutral' | 'caution'
  headline: string
  suitable: string
  avoid: string
}

/** one day's calendar detail → what the card shows. null when the day has no percent (the card cannot
 *  draw a grade box without one — same rule as home-fortune's normalize). PURE */
export function dayDetailToCard(detail: Partial<DayDetail> | null | undefined): DayCard | null {
  if (!detail || typeof detail.overallPercent !== 'number' || Number.isNaN(detail.overallPercent)) return null
  const v = detail.verdict
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && s.trim() !== '').join(' / ') : '')
  return {
    grade: typeof detail.grade === 'string' ? detail.grade : '',
    percent: Math.max(0, Math.min(100, detail.overallPercent)),
    verdict: v === 'good' || v === 'caution' ? v : 'neutral',
    headline: (typeof detail.summary === 'string' ? detail.summary : '').replace(/\s*\(เหมาะ\s*\d+\s*%\)\s*$/, '').trim(),
    suitable: list(detail.suitable),
    avoid: list(detail.avoid),
  }
}
