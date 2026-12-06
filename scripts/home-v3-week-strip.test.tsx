// @vitest-environment jsdom
// Home v3 slice 5 — the seven-day strip on home's fortune card (Figma 55755:958).
//
// Pins: the seven days are today + 6 (the calendar's free window, open to every member — owner
// 2026-11-30 "เปิดครบทุกคน"), a month end reads two months, locked or missing days draw neutral dots, the
// header goes month-only with a strip, tapping a day switches the body to that day's calendar card (and
// ดูดวงฉันแบบเต็ม follows it), the old body stays while the new day loads, a failed day snaps back with a
// message, and the strip reads only the calendar's own routes.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('next/router', () => ({ useRouter: () => ({ pathname: '/v2', push: vi.fn(), query: {}, isReady: true }) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('next/link', () => ({ default: ({ href, children, className, 'data-testid': tid }: { href: string; children: React.ReactNode; className?: string; 'data-testid'?: string }) => (
  <a href={href} className={className} data-testid={tid}>{children}</a>
) }))
vi.mock('@/lib/auth/use-current-user', () => ({ useCurrentUser: () => ({ user: null, loading: false }) }))
vi.mock('@/lib/analytics/track', () => ({ track: () => ({ ok: true }) }))

import { buildWeek, dayDetailToCard, monthsOf, thaiMonthYear, weekDates, weekdayTh } from '@/features/v2-home/fortune-week'
import { HomeFortuneCard, type HomeFortuneCardProps } from '@/features/v2-home/components/HomeFortuneCard'
import { LoadedFortune } from '@/features/v2-home/components/V2HomeScreen'
import { resetWeekMemo } from '@/features/v2-home/hooks/useWeekStrip'
import { resetDayColorsMemo } from '@/features/v2-home/hooks/useDayColors'

const ROOT = process.cwd()
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8')

const person = { dob: '1990-03-15', time: '08:30', gender: 'male' } as never
const fortune = {
  percent: 75, grade: 'B', verdict: 'good' as const, headline: 'วันนี้ดวงดี', date: '2026-11-30',
  best: { text: 'งานวันนี้' }, worst: { text: 'เลี่ยงวันนี้' }, chartElements: ['ไม้'],
}

type Call = { url: string; body: Record<string, unknown> | null }
let calls: Call[] = []
let dayAnswer: (date: string) => unknown = () => null

function monthDays(year: number, month: number) {
  const n = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return Array.from({ length: n }, (_, i) => {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`
    return { date, dayOfMonth: i + 1, dayGanzhi: '', overallPercent: 60 + (i % 5) * 5, grade: ['B', 'B-', 'C+', 'C', 'A'][i % 5], wanPhra: false }
  })
}

beforeEach(() => {
  calls = []
  dayAnswer = (date) => ({ detail: { date, overallPercent: 52, grade: 'C+', summary: `ดวงวันที่ ${date}`, suitable: ['ก', 'ข'], avoid: ['ค'] } })
  resetWeekMemo()
  resetDayColorsMemo()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null
    calls.push({ url, body })
    const ok = (j: unknown) => ({ ok: true, json: async () => j }) as Response
    if (url === '/api/v2/calendar-month') {
      const [y, m] = String(body?.month).split('-').map(Number)
      return ok({ allowed: true, year: y, month: m, days: monthDays(y, m) })
    }
    if (url === '/api/v2/day-detail') return ok(dayAnswer(String(body?.date)))
    if (url.startsWith('/api/v2/day-colors')) return ok({ colors: [{ element: 'ไม้', colors: 'เขียว' }] })
    return ok({})
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('home v3 slice 5 — the week (pure)', () => {
  it('is today and the next six, crossing a month end; two months are read then', () => {
    expect(weekDates('2026-11-30')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'])
    expect(monthsOf(weekDates('2026-11-30'))).toEqual([{ year: 2026, month: 11 }, { year: 2026, month: 12 }])
    expect(monthsOf(weekDates('2026-11-10'))).toEqual([{ year: 2026, month: 11 }])
    expect(weekDates('nope')).toEqual([])
  })

  it('names weekdays and the month the design\'s way', () => {
    expect(weekdayTh('2026-11-30')).toBe('จ')
    expect(weekdayTh('2026-12-06')).toBe('อา')
    expect(thaiMonthYear('2026-11-30')).toBe('พฤศจิกายน 2569')
    expect(thaiMonthYear('x')).toBe('')
  })

  it('keeps a locked or missing day\'s number and weekday with no grade', () => {
    const week = buildWeek(['2026-11-30', '2026-12-01', '2026-12-02'], [
      { date: '2026-11-30', dayOfMonth: 30, dayGanzhi: '', overallPercent: 75, grade: 'B', wanPhra: false },
      { date: '2026-12-01', dayOfMonth: 1, dayGanzhi: '', overallPercent: null, grade: null, wanPhra: false, locked: true },
    ])
    expect(week.map((d) => [d.dayOfMonth, d.weekday, d.grade])).toEqual([[30, 'จ', 'B'], [1, 'อ', null], [2, 'พ', null]])
  })

  it('turns a calendar day into the card, or null without a percent', () => {
    expect(dayDetailToCard({ overallPercent: 140, grade: 'A', summary: 'ดี (เหมาะ 90%)', suitable: ['ก', ' ', 'ข'], avoid: [] })).toEqual({
      grade: 'A', percent: 100, verdict: 'neutral', headline: 'ดี', suitable: 'ก / ข', avoid: '',
    })
    expect(dayDetailToCard({ overallPercent: null } as never)).toBeNull()
    expect(dayDetailToCard(null)).toBeNull()
  })
})

const base: HomeFortuneCardProps = {
  grade: 'B', percent: 75, verdict: 'good', headline: 'วันนี้ดวงดี', dateLine: '30 พฤศจิกายน 2569', date: '2026-11-30',
  suitable: 'ก', avoid: 'ข', dayColors: [], chartColors: [],
}

describe('home v3 slice 5 — the strip on the card', () => {
  it('draws seven days, marks the selected one, and calls onSelect', () => {
    const onSelect = vi.fn()
    const days = buildWeek(weekDates('2026-11-30'), monthDays(2026, 11).concat(monthDays(2026, 12)))
    render(<HomeFortuneCard {...base} monthLine="พฤศจิกายน 2569" strip={{ days, selected: '2026-11-30', onSelect }} />)
    expect(screen.getByTestId('fortune-date').textContent).toBe('ดวงวันนี้ · พฤศจิกายน 2569')
    expect(screen.getAllByRole('tab').length).toBe(7)
    expect(screen.getByTestId('home-week-day-0').getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByTestId('home-week-day-3'))
    expect(onSelect).toHaveBeenCalledWith('2026-12-03')
  })

  it('holds seven placeholders while loading, and keeps the full-date header without a strip', () => {
    render(<HomeFortuneCard {...base} monthLine="พฤศจิกายน 2569" strip={{ days: undefined, selected: '2026-11-30', onSelect: () => {} }} />)
    expect(screen.getAllByTestId('home-week-skeleton').length).toBe(7)
    cleanup()
    render(<HomeFortuneCard {...base} monthLine="พฤศจิกายน 2569" />)
    expect(screen.getByTestId('fortune-date').textContent).toBe('ดวงวันนี้ · 30 พฤศจิกายน 2569')
    expect(screen.queryByTestId('home-week')).toBeNull()
  })
})

// Slice 25 (owner, design D, 2026-12-07): home shows today only so the blue card fits the first screen. The strip
// stays in HomeFortuneCard (tested above) but home no longer passes it, so the day-switching cases moved out.
describe('home v3 slice 25 — home shows today only', () => {
  it('with a birth input: no strip, no month or day read, the full date, and today\'s body and link', async () => {
    render(<LoadedFortune fortune={fortune} person={person} />)
    await waitFor(() => expect(screen.getByTestId('home-fortune-day-colors').textContent).toContain('สีมงคลวันนี้'))
    expect(screen.queryByTestId('home-week')).toBeNull()
    expect(screen.queryAllByRole('tab').length).toBe(0)
    expect(calls.some((c) => c.url === '/api/v2/calendar-month' || c.url === '/api/v2/day-detail')).toBe(false)
    expect(screen.getByTestId('fortune-date').textContent).toBe('ดวงวันนี้ · 30 พฤศจิกายน 2569')
    expect(screen.getByTestId('home-fortune-body').getAttribute('data-day')).toBe('')
    expect(screen.getByTestId('fortune-headline').textContent).toBe('วันนี้ดวงดี')
    expect(screen.getByTestId('home-fortune-full').getAttribute('href')).toBe('/v2/calendar/2026-11-30')
    expect(calls.some((c) => c.url === '/api/v2/day-colors?date=2026-11-30')).toBe(true)
  })

  it('no birth input → no strip, the card keeps its full date', () => {
    render(<LoadedFortune fortune={fortune} person={null} />)
    expect(screen.queryByTestId('home-week')).toBeNull()
    expect(screen.getByTestId('fortune-date').textContent).toBe('ดวงวันนี้ · 30 พฤศจิกายน 2569')
    expect(calls.some((c) => c.url === '/api/v2/calendar-month')).toBe(false)
  })
})

describe('home v3 slice 5 — boundaries', () => {
  it('reads only the calendar\'s own routes and changes none of them', () => {
    const hook = src('features/v2-home/hooks/useWeekStrip.ts')
    expect(hook).toContain("from '@/features/v2-calendar/hooks/fetch-month'")
    expect(hook).toContain("from '@/features/v2-calendar/hooks/fetch-day-detail'")
    expect(src('features/v2-home/fortune-week.ts')).toContain("import { freeWindowDates } from '@/lib/v2/entitlement'")
    expect(src('features/v2-home/components/HomeFortuneCard.tsx')).not.toMatch(/locked|ปลดล็อก|upgrade/)
  })
})
