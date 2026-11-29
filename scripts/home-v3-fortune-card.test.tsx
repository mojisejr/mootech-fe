// @vitest-environment jsdom
// Home v3 slice 2 — the fortune card as designed (Figma "Mumate app V3" daily-card 55755:948).
//
// Pins: the card's parts and what it leaves out (no แชร์ให้เพื่อน, no seven-day strip), the link of
// ดูดวงฉันแบบเต็ม, the grade colours, the two colour rows and their sources, the day-colours route, the
// life-path read inside home-fortune (and that it writes only home's own cache row), and that the
// calendar keeps the shared DailyFortuneCard untouched.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const db = vi.hoisted(() => ({ calls: [] as string[], cached: null as unknown }))
const bazi = vi.hoisted(() => ({ calls: [] as string[], lifePath: { favorableElementsTh: ['น้ำ', 'ไม้', 'น้ำ', 'x'] } as unknown, lifePathOk: true }))
const almanac = vi.hoisted(() => ({ days: [] as unknown[], fail: false }))

vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('next/link', () => ({ default: ({ href, children, className, 'data-testid': tid }: { href: string; children: React.ReactNode; className?: string; 'data-testid'?: string }) => (
  <a href={href} className={className} data-testid={tid}>{children}</a>
) }))
vi.mock('@/lib/db', () => ({
  db: {
    execute: async (q: { queryChunks?: unknown[] }) => {
      const text = JSON.stringify(q?.queryChunks ?? q)
      db.calls.push(text)
      if (text.includes('SELECT payload')) return db.cached ? [{ payload: db.cached }] : []
      return []
    },
  },
}))
vi.mock('@/lib/v2/resolve-user', () => ({ resolveOptionalRouteMember: async () => 'member-1' }))
vi.mock('@/lib/bazi-bridge/engine-birth', () => ({ mergeEngineBirth: async () => ({}) }))
vi.mock('@/lib/bazi/fetch', () => ({
  baziFetch: async (url: string) => {
    bazi.calls.push(url)
    if (url.endsWith('/api/bazi/life-path')) {
      return { ok: bazi.lifePathOk, json: async () => bazi.lifePath }
    }
    return {
      ok: true,
      json: async () => ({
        fortune: { date: '2026-11-30', percent: 75, grade: 'B', verdict: 'good', summaryHeadline: 'วันนี้ดวงดี', summaryItems: [{ key: 'best', text: 'a / b' }, { key: 'worst', text: 'c' }] },
        persona: { elementTh: 'ไม้', strengthLabel: 'ดิถีแข็ง' },
      }),
    }
  },
}))
vi.mock('@/lib/v2-calendar/month', async (orig) => ({
  ...(await orig<typeof import('@/lib/v2-calendar/month')>()),
  fetchAlmanacDays: async () => {
    if (almanac.fail) throw new Error('down')
    return almanac.days
  },
}))

import { HomeFortuneCard, facetLine, gradeFill, type HomeFortuneCardProps } from '@/features/v2-home/components/HomeFortuneCard'
import { CHART_HEX_TH, chartChips, dayChips } from '@/features/v2-home/fortune-colors'
import { resetDayColorsMemo, useDayColors } from '@/features/v2-home/hooks/useDayColors'
import dayColorsHandler, { parseDay, pickDayColors } from '@/pages/api/v2/day-colors'
import homeFortuneHandler, { normalizeChartElements } from '@/pages/api/home-fortune'

const ROOT = process.cwd()
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8')

function mockRes() {
  const r = { statusCode: 0, body: undefined as unknown, status(c: number) { r.statusCode = c; return r }, json(b: unknown) { r.body = b; return r }, setHeader() { return r } }
  return r
}

const base: HomeFortuneCardProps = {
  grade: 'B',
  percent: 75,
  verdict: 'good',
  headline: 'วันนี้ดวงดี แค่เริ่มก็สำเร็จแล้ว',
  dateLine: '30 พฤศจิกายน 2569',
  date: '2026-11-30',
  suitable: 'เริ่มต้นโปรเจกต์ใหม่ / เจรจาเรื่องการเงิน',
  avoid: 'ตัดสินใจด้วยอารมณ์',
  dayColors: [{ name: 'เขียว', hex: '#2E9E5B' }],
  chartColors: [{ name: 'เขียวเข้ม', hex: '#388659' }, { name: 'น้ำเงิน', hex: '#1455A4' }],
}

beforeEach(() => {
  db.calls = []
  db.cached = null
  bazi.calls = []
  bazi.lifePathOk = true
  bazi.lifePath = { favorableElementsTh: ['น้ำ', 'ไม้', 'น้ำ', 'x'] }
  almanac.days = []
  almanac.fail = false
  resetDayColorsMemo()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('home v3 slice 2 — the card', () => {
  it('renders the designed parts: header + calendar link, grade box, bar, both lines, both colour rows, one button', () => {
    render(<HomeFortuneCard {...base} />)
    expect(screen.getByTestId('fortune-date').textContent).toBe('ดวงวันนี้ · 30 พฤศจิกายน 2569')
    expect(screen.getByTestId('home-open-calendar').getAttribute('href')).toBe('/v2/calendar')
    expect(screen.getByTestId('fortune-grade').textContent).toBe('B')
    expect(screen.getByTestId('fortune-pct').textContent).toBe('75%')
    expect((screen.getByTestId('home-fortune-bar') as HTMLElement).style.width).toBe('75%')
    expect(screen.getByTestId('home-fortune-suitable').textContent).toContain('เริ่มต้นโปรเจกต์ใหม่ · เจรจาเรื่องการเงิน')
    expect(screen.getByTestId('home-fortune-avoid').textContent).toContain('ตัดสินใจด้วยอารมณ์')
    expect(screen.getByTestId('home-fortune-day-colors').textContent).toBe('สีมงคลวันนี้เขียว')
    expect(screen.getByTestId('home-fortune-chart-colors').textContent).toBe('สีตามพื้นดวงเขียวเข้มน้ำเงิน')
  })

  it('ดูดวงฉันแบบเต็ม opens the calendar page of the fortune\'s day (owner, 2026-11-30)', () => {
    render(<HomeFortuneCard {...base} />)
    expect(screen.getByTestId('home-fortune-full').getAttribute('href')).toBe('/v2/calendar/2026-11-30')
    cleanup()
    render(<HomeFortuneCard {...base} date="" />)
    expect(screen.getByTestId('home-fortune-full').getAttribute('href')).toBe('/v2/calendar')
  })

  it('leaves out แชร์ให้เพื่อน; without a strip prop no strip renders (the strip is slice 5)', () => {
    const { container } = render(<HomeFortuneCard {...base} />)
    expect(container.textContent).not.toContain('แชร์')
    expect(container.querySelectorAll('a').length).toBe(2)
    expect(screen.queryByTestId('home-week')).toBeNull()
    expect(src('features/v2-home/components/HomeFortuneCard.tsx')).not.toMatch(/navigator\.share/)
  })

  it('colour rows: loading keeps a placeholder, empty groups hide, nothing at all hides the row', () => {
    render(<HomeFortuneCard {...base} dayColors={undefined} />)
    expect(screen.getByTestId('home-fortune-day-colors').querySelector('.animate-pulse')).not.toBeNull()
    cleanup()
    render(<HomeFortuneCard {...base} dayColors={[]} />)
    expect(screen.queryByTestId('home-fortune-day-colors')).toBeNull()
    expect(screen.getByTestId('home-fortune-chart-colors')).toBeTruthy()
    cleanup()
    render(<HomeFortuneCard {...base} dayColors={[]} chartColors={[]} />)
    expect(screen.queryByTestId('home-fortune-colors')).toBeNull()
  })

  it('grade box colours come from the grade scale; a missing grade falls back to the verdict, never to D- red', () => {
    expect(gradeFill('B', 'good')).toEqual({ fill: '#66BB6A', ink: '#FFFFFF' })
    expect(gradeFill('B-', 'good').fill).toBe('#8BC34A')
    expect(gradeFill('C+', 'neutral')).toEqual({ fill: '#CDDC39', ink: '#374151' })
    expect(gradeFill('C', 'caution').fill).toBe('#FFA726')
    expect(gradeFill('', 'good').fill).toBe('#66BB6A')
    expect(gradeFill('', 'caution').fill).toBe('#F57C00')
    render(<HomeFortuneCard {...base} grade="" />)
    expect(screen.queryByTestId('fortune-grade')).toBeNull()
    expect(screen.getByTestId('fortune-pct').textContent).toBe('75%')
  })

  it('clamps the percent and writes the facet text the design\'s way', () => {
    render(<HomeFortuneCard {...base} percent={140} />)
    expect(screen.getByTestId('fortune-pct').textContent).toBe('100%')
    expect(facetLine('a / b /  c')).toBe('a · b · c')
    expect(facetLine('')).toBe('—')
  })
})

describe('home v3 slice 2 — colour sources', () => {
  it('สีตามพื้นดวง uses exactly ดวงของฉัน\'s hexes (DestinyScreen LUCKY_HEX_TH)', () => {
    const destiny = src('features/v2-destiny/components/DestinyScreen.tsx')
    const block = /const LUCKY_HEX_TH[^{]*\{([^}]*)\}/.exec(destiny)?.[1] ?? ''
    const theirs = Object.fromEntries([...block.matchAll(/(\S+):\s*"(#[0-9A-Fa-f]{6})"/g)].map((m) => [m[1], m[2].toUpperCase()]))
    expect(Object.keys(theirs).length).toBe(5)
    expect(Object.fromEntries(Object.entries(CHART_HEX_TH).map(([k, v]) => [k, v.toUpperCase()]))).toEqual(theirs)
  })

  it('chartChips keeps the engine order and drops unknown or repeated elements', () => {
    expect(chartChips(['น้ำ', 'ไม้', 'น้ำ', 'x']).map((c) => c.hex)).toEqual(['#1455A4', '#388659'])
    expect(chartChips(undefined)).toEqual([])
  })

  it('dayChips splits the almanac strings, takes swatches from the calendar\'s table, keeps unknown names', () => {
    const chips = dayChips([{ element: 'ไม้', colors: 'เขียว ฟ้า' }, { element: 'น้ำ', colors: 'ฟ้า ม่วงคราม' }])
    expect(chips.map((c) => c.name)).toEqual(['เขียว', 'ฟ้า', 'ม่วงคราม'])
    expect(chips[0].hex).toBe('#2E9E5B')
    expect(chips[2].hex).toBe('#EDEFF2')
  })

  it('useDayColors asks once per day, remembers a good answer, and gives [] for a bad date', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ colors: [{ element: 'ไม้', colors: 'เขียว' }] }) } as Response)
    function Probe({ date }: { date: string }) {
      const c = useDayColors(date)
      return <p data-testid="probe">{c === undefined ? 'loading' : c.map((x) => x.name).join(',') || 'none'}</p>
    }
    const a = render(<Probe date="2026-11-30" />)
    expect(screen.getByTestId('probe').textContent).toBe('loading')
    await waitFor(() => expect(screen.getByTestId('probe').textContent).toBe('เขียว'))
    a.unmount()
    render(<Probe date="2026-11-30" />)
    expect(screen.getByTestId('probe').textContent).toBe('เขียว')
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(String(fetchSpy.mock.calls[0][0])).toBe('/api/v2/day-colors?date=2026-11-30')
    cleanup()
    render(<Probe date="" />)
    expect(screen.getByTestId('probe').textContent).toBe('none')
  })
})

describe('home v3 slice 2 — /api/v2/day-colors', () => {
  it('parses only YYYY-MM-DD and picks the day\'s colours from the almanac', () => {
    expect(parseDay('2026-11-30')).toEqual({ date: '2026-11-30', yearBE: 2569, month: 11 })
    expect(parseDay('2026-13-01')).toBeNull()
    expect(parseDay('x')).toBeNull()
    const days = [{ date: '2026-11-29', colors: [{ element: 'ไฟ', colors: 'แดง' }] }, { date: '2026-11-30', colors: [{ element: 'ไม้', colors: 'เขียว' }, { element: 'ดิน', colors: '' }] }]
    expect(pickDayColors(days, '2026-11-30')).toEqual([{ element: 'ไม้', colors: 'เขียว' }])
    expect(pickDayColors(null, '2026-11-30')).toEqual([])
  })

  it('answers GET with the colours, 400 for a bad date, and an empty degraded answer when the almanac is down', async () => {
    almanac.days = [{ date: '2026-11-30', colors: [{ element: 'ไม้', colors: 'เขียว' }] }]
    let res = mockRes()
    await dayColorsHandler({ method: 'GET', query: { date: '2026-11-30' } } as never, res as never)
    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual({ date: '2026-11-30', colors: [{ element: 'ไม้', colors: 'เขียว' }] })
    res = mockRes()
    await dayColorsHandler({ method: 'GET', query: { date: 'nope' } } as never, res as never)
    expect(res.statusCode).toBe(400)
    almanac.fail = true
    res = mockRes()
    await dayColorsHandler({ method: 'GET', query: { date: '2026-11-30' } } as never, res as never)
    expect(res.body).toEqual({ date: '2026-11-30', colors: [], degraded: true })
    expect(db.calls).toEqual([])
  })
})

describe('home v3 slice 2 — home-fortune reads the favourable elements', () => {
  it('normalizeChartElements keeps distinct non-empty strings', () => {
    expect(normalizeChartElements({ favorableElementsTh: [' น้ำ', 'ไม้', 'น้ำ', 3, ''] })).toEqual(['น้ำ', 'ไม้'])
    expect(normalizeChartElements(null)).toEqual([])
  })

  it('calls life-path beside /api/home, puts chartElements on the fortune, writes only home\'s own cache, never the destiny cache', async () => {
    const res = mockRes()
    await homeFortuneHandler({ method: 'POST', body: { person: { dob: '1990-03-15', time: '08:30', gender: 'male' } } } as never, res as never)
    const body = res.body as { fortune: { chartElements: string[]; percent: number } }
    expect(body.fortune.percent).toBe(75)
    expect(body.fortune.chartElements).toEqual(['น้ำ', 'ไม้', 'x'])
    expect(bazi.calls.some((u) => u.endsWith('/api/bazi/life-path'))).toBe(true)
    expect(bazi.calls.some((u) => u.endsWith('/api/home'))).toBe(true)
    const writes = db.calls.filter((c) => c.includes('INSERT'))
    expect(writes.length).toBe(1)
    expect(writes[0]).toContain('bazi_home_fortune_cache')
    expect(db.calls.join('\n')).not.toContain('bazi_destiny_cache')
    expect(db.calls.find((c) => c.includes('SELECT payload'))).toContain('v2|')
  })

  it('a failed life-path costs only the colour row, never the fortune', async () => {
    bazi.lifePathOk = false
    const res = mockRes()
    await homeFortuneHandler({ method: 'POST', body: { person: { dob: '1990-03-15' } } } as never, res as never)
    const body = res.body as { fortune: { chartElements: string[]; grade: string } }
    expect(body.fortune.grade).toBe('B')
    expect(body.fortune.chartElements).toEqual([])
  })
})

describe('home v3 slice 2 — boundaries', () => {
  it('home renders HomeFortuneCard; the calendar keeps the shared DailyFortuneCard, calendar variant', () => {
    const home = src('features/v2-home/components/V2HomeScreen.tsx')
    expect(home).toContain('<HomeFortuneCard')
    expect(home).not.toMatch(/<DailyFortuneCard\s|import[^\n]*DailyFortuneCard/)
    expect(home).toContain('data-testid="home-fortune"') // the guide tour still targets this
    const cal = src('pages/v2/calendar.tsx')
    expect(cal).toMatch(/<DailyFortuneCard[\s\S]*?variant="calendar"/)
  })
})
