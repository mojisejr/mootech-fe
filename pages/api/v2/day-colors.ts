// GET /api/v2/day-colors?date=YYYY-MM-DD — the day's lucky colours for home's fortune card (Home v3 slice 2).
//
// UNGATED, like /api/v2/almanac-month: the colours are the almanac's, the same for every viewer, and the
// calendar's day page already shows them to free members (FREE_DAY_DETAIL_FIELDS carries `colors`). The
// value comes from the SAME almanac fetch and in-process cache the calendar uses (fetchAlmanacDays), so
// home and the calendar can never disagree, and nothing is written to any database table.
//
// Why not /api/v2/day-detail: that route runs the per-member man-vs-day compute and writes a per-member
// cache row, to answer a question (today's colours) that does not depend on the member at all.
import type { NextApiRequest, NextApiResponse } from 'next'
import { fetchAlmanacDays } from '@/lib/v2-calendar/month'

export type DayColorsResponse = { date: string; colors: { element: string; colors: string }[]; degraded?: true }

const str = (v: unknown) => (typeof v === 'string' ? v : '')

export function parseDay(input: unknown): { date: string; yearBE: number; month: number } | null {
  if (typeof input !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim())
  if (!m) return null
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3])
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  return { date: `${m[1]}-${m[2]}-${m[3]}`, yearBE: y + 543, month: mo }
}

/** the almanac day's `colors` → `{element, colors}` strings, nothing else. PURE */
export function pickDayColors(days: unknown, date: string): { element: string; colors: string }[] {
  const list = Array.isArray(days) ? days : []
  const day = list.find((x) => (x as { date?: unknown } | null)?.date === date) as { colors?: unknown } | undefined
  const colors = Array.isArray(day?.colors) ? day.colors : []
  return colors
    .map((c) => ({ element: str((c as { element?: unknown })?.element), colors: str((c as { colors?: unknown })?.colors) }))
    .filter((c) => c.colors.trim() !== '')
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<DayColorsResponse | { error: string }>) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  const parsed = parseDay(req.query.date)
  if (!parsed) return res.status(400).json({ error: 'Invalid date; expected "YYYY-MM-DD".' })
  try {
    const days = await fetchAlmanacDays(parsed.yearBE, parsed.month)
    return res.status(200).json({ date: parsed.date, colors: pickDayColors(days, parsed.date) })
  } catch {
    // almanac unreachable → no colours; the card hides the row rather than failing (never a 5xx)
    return res.status(200).json({ date: parsed.date, colors: [], degraded: true })
  }
}
