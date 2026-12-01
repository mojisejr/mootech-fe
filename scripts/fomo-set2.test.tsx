// @vitest-environment jsdom
// FOMO set 2 (plan slice 9, revision 1.1) — Figma FOMO page 55755:7253, notes 15 and 05.
//
// Pins:
//   15 · "ใบนี้ออกแค่ N% ของคนที่เสี่ยงวันนี้" only with ≥ 50 draws today and a share under 2.5% (the deck has 21
//        sticks, so the design's under-5% would fire on most draws); N is the real share; an unread or thin count
//        shows nothing; the badge does what แชร์ผลนี้ does.
//   05 · "วันทองของคุณอีก N วัน" for the nearest A+/A/A− day 1–3 days ahead with no reminder on it; paid members
//        only, and the reminder list is read only for them; the pill opens that day's reminder sheet (?remind=1),
//        where the member still picks the ยาม and where it rings.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { rareStickLabel, RARE_MIN_DRAWS, RARE_MAX_SHARE } from '@/features/v2-fortune/siamsi-rare'
import { nextGoldenDay, goldenDayText, GOLDEN_GRADES } from '@/features/v2-calendar/golden-day'
import type { CalendarDay } from '@/features/v2-calendar/types'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('15 · rare stick rule', () => {
  const today = (total: number, n: number, card = 6) => ({ day: '2026-12-01', total, counts: { [String(card)]: n } })

  it('the owner\'s line: at least 50 draws and a share under 2.5%', () => {
    expect(RARE_MIN_DRAWS).toBe(50)
    expect(RARE_MAX_SHARE).toBe(0.025)
    expect(rareStickLabel(today(100, 2), 6)).toBe('ใบนี้ออกแค่ 2% ของคนที่เสี่ยงวันนี้')
    expect(rareStickLabel(today(400, 3), 6)).toBe('ใบนี้ออกไม่ถึง 1% ของคนที่เสี่ยงวันนี้')
  })

  it('an even share (≈ 4.8% of 21 sticks), a common stick or a thin day shows nothing', () => {
    expect(rareStickLabel(today(210, 10), 6)).toBeNull() // 4.8%
    expect(rareStickLabel(today(100, 3), 6)).toBeNull() // 3% ≥ 2.5%
    expect(rareStickLabel(today(49, 1), 6)).toBeNull() // fewer than 50 draws
  })

  it('a stick missing from the count, an unread count or garbage shows nothing — never a made-up %', () => {
    expect(rareStickLabel(today(100, 1, 9), 6)).toBeNull()
    expect(rareStickLabel(null, 6)).toBeNull()
    expect(rareStickLabel({ day: '', total: Number.NaN, counts: {} }, 6)).toBeNull()
  })

  it('the fe route proxies the engine through baziFetch, members only, and answers 503 on failure', () => {
    const route = src('pages/api/v2/siamsi-today.ts')
    expect(route).toContain('baziFetch(`${base}/api/immortal-cards/siamsi/today`)')
    expect(route).toContain('resolveRouteMember(req, res)')
    expect(route).toContain('res.status(503)')
  })
})

describe('05 · golden day rule', () => {
  const day = (date: string, grade: string, locked = false): CalendarDay => ({ date, day: Number(date.slice(8)), ganzhi: '', percent: 80, grade, locked } as CalendarDay)
  const none = () => false

  it('the nearest A+/A/A− day 1–3 days ahead', () => {
    expect([...GOLDEN_GRADES].sort()).toEqual(['A', 'A+', 'A-'])
    const days = [day('2026-12-01', 'A+'), day('2026-12-02', 'B'), day('2026-12-03', 'A-'), day('2026-12-04', 'A+')]
    expect(nextGoldenDay(days, '2026-12-01', none)).toEqual({ date: '2026-12-03', inDays: 2 })
    expect(goldenDayText(2)).toBe('วันทองของคุณอีก 2 วัน')
  })

  it('today itself, a day four ahead, a B+ day or a locked day does not count', () => {
    expect(nextGoldenDay([day('2026-12-01', 'A'), day('2026-12-05', 'A')], '2026-12-01', none)).toBeNull()
    expect(nextGoldenDay([day('2026-12-02', 'B+')], '2026-12-01', none)).toBeNull()
    expect(nextGoldenDay([day('2026-12-02', 'A', true)], '2026-12-01', none)).toBeNull()
  })

  it('a day that already has a reminder is skipped for the next one', () => {
    const days = [day('2026-12-02', 'A'), day('2026-12-04', 'A+')]
    expect(nextGoldenDay(days, '2026-12-01', (d) => d === '2026-12-02')).toEqual({ date: '2026-12-04', inDays: 3 })
  })

  it('across a month end the next month is not loaded, so nothing is guessed', () => {
    expect(nextGoldenDay([day('2026-11-30', 'A')], '2026-11-30', none)).toBeNull()
  })

  it('the month mounts the row only for paid members; the day page opens the sheet on ?remind=1', () => {
    const month = src('pages/v2/calendar.tsx')
    expect(month).toContain('{isPaid === true && <GoldenDayFomo days={month.days} todayISO={todayISO} />}')
    const dayPage = src('pages/v2/calendar/[date].tsx')
    expect(dayPage).toContain("router.query.remind !== '1'")
    expect(dayPage).toContain('draft.open(date)')
  })
})

// ── rendered ────────────────────────────────────────────────────────────────────────────────────
vi.mock('next/link', () => ({ default: ({ href, children, className, 'data-testid': tid }: { href: string; children: React.ReactNode; className?: string; 'data-testid'?: string }) => (
  <a href={href} className={className} data-testid={tid}>{children}</a>
) }))
vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('@/features/auth/hooks/useV2Tier', () => ({ useV2Tier: () => ({ tier: null, isPaid: null, loading: false }) }))
vi.mock('@/lib/auth/use-current-user', () => ({ useCurrentUser: () => ({ userId: 'test-user-id', status: 'authed' }) }))
vi.mock('@/features/v2-fortune/components/SiamsiRitual', () => ({
  SiamsiRitual: (p: { ready: boolean; onDone: () => void }) => {
    React.useEffect(() => { if (p.ready) p.onDone() }, [p])
    return React.createElement('div', { 'data-testid': 'sage-loading' })
  },
}))
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), query: {}, pathname: '/v2/fortune/sage', isReady: true }) }))

let todayBody: unknown = null
let remindersStatus = 200
let reminders: Array<{ id: string; date: string; yamId: string }> = []
const fetchMock = vi.fn(async (url: string) => {
  const u = String(url)
  if (u.includes('/api/v2/siamsi-today')) return todayBody ? { ok: true, status: 200, json: async () => todayBody } : { ok: false, status: 503, json: async () => ({}) }
  if (u.includes('/api/fortune/sage')) return { ok: true, status: 200, json: async () => ({ card: { no: 6, name: 'ฮั่นเจ็งหลีตีกลอง', overall: 'ดี' }, question: null, qi: null }) }
  if (u.includes('/api/v2/reminders')) return { ok: remindersStatus === 200, status: remindersStatus, text: async () => '', json: async () => ({ reminders }) }
  return { ok: true, status: 200, json: async () => ({}) }
})
vi.stubGlobal('fetch', fetchMock)

import FortuneSagePage from '@/pages/v2/fortune/sage'
import { GoldenDayFomo } from '@/features/v2-calendar/components/GoldenDayRow'

beforeEach(() => { todayBody = null; remindersStatus = 200; reminders = []; fetchMock.mockClear(); try { localStorage.clear() } catch { /* per case */ } })
afterEach(() => cleanup())

describe('15 · rendered on the เซียมซี result', () => {
  it('a rare stick today shows the badge above the stick number', async () => {
    todayBody = { day: '2026-12-01', total: 120, counts: { '6': 2 } }
    render(<FortuneSagePage />)
    fireEvent.click(screen.getByTestId('sage-draw'))
    await waitFor(() => expect(screen.getByTestId('sage-rare').textContent).toBe('ใบนี้ออกแค่ 2% ของคนที่เสี่ยงวันนี้'))
  })

  it('no count → no badge, the result is unchanged', async () => {
    render(<FortuneSagePage />)
    fireEvent.click(screen.getByTestId('sage-draw'))
    await waitFor(() => expect(screen.getByTestId('sage-result')).toBeTruthy())
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/api/v2/siamsi-today'))).toBe(true))
    expect(screen.queryByTestId('sage-rare')).toBeNull()
  })
})

describe('05 · rendered row', () => {
  const now = new Date()
  const iso = (n: number) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + n)); return d.toISOString().slice(0, 10) }
  const days = [0, 1, 2, 3].map((n) => ({ date: iso(n), day: n + 1, ganzhi: '', percent: 80, grade: n === 2 ? 'A' : 'C' } as CalendarDay))

  it('shows the nearest golden day with the pill to that day\'s reminder sheet', async () => {
    render(<GoldenDayFomo days={days} todayISO={iso(0)} />)
    await waitFor(() => expect(screen.getByTestId('calendar-golden-day').textContent).toContain('วันทองของคุณอีก 2 วัน'))
    expect(screen.getByTestId('calendar-golden-day-remind').getAttribute('href')).toBe(`/v2/calendar/${iso(2)}?remind=1`)
    expect(screen.getByTestId('calendar-golden-day-open').getAttribute('href')).toBe(`/v2/calendar/${iso(2)}`)
  })

  it('a reminder already on that day, or an unreadable list, shows nothing', async () => {
    reminders = [{ id: 'r1', date: iso(2), yamId: 'y1' }]
    const { unmount } = render(<GoldenDayFomo days={days} todayISO={iso(0)} />)
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/api/v2/reminders'))).toBe(true))
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.queryByTestId('calendar-golden-day')).toBeNull()
    unmount()
    reminders = []
    remindersStatus = 500
    render(<GoldenDayFomo days={days} todayISO={iso(0)} />)
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.queryByTestId('calendar-golden-day')).toBeNull()
  })
})
