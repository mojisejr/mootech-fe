// @vitest-environment jsdom
// Home v3 slice 3 — FOMO 11 (+N ฟรี on the QI chip) and FOMO 01's check-in streak line (Figma FOMO page 55755:7253).
//
// Pins: both lines come from the wallet the check-in screen reads, decided with the check-in screen's own
// helpers; the badge shows only while today's daily QI is unclaimed and the catalog gives its amount; the
// streak line shows only while the streak is alive and not yet extended today; an unreadable wallet shows no
// line at all (never a guessed count); both lines lead to /v2/qi/checkin and home never claims.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

vi.mock('next/image', () => ({ default: () => null }))
vi.mock('next/link', () => ({ default: ({ href, children, className, 'data-testid': tid }: { href: string; children: React.ReactNode; className?: string; 'data-testid'?: string }) => (
  <a href={href} className={className} data-testid={tid}>{children}</a>
) }))
vi.mock('@/lib/analytics/track', () => ({ track: () => ({ ok: true }) }))

import { dailyLoginQi, qiFomo, streakLine, freeQiBadge, freeQiBubble } from '@/features/v2-home/fomo-qi'
import { QiChip } from '@/features/v2-home/components/QiChip'
import { CheckinStreakLine } from '@/features/v2-home/components/CheckinStreakLine'
import { useHomeQi } from '@/features/v2-home/hooks/useHomeQi'
import { checkinStreak } from '@/features/v2-qi/qi-model'

const ROOT = process.cwd()
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8')

const TODAY = '2026-11-30'
// 10:00 Bangkok on that day (03:00 UTC)
const login = (day: string, id = day) => ({ id, qiDelta: 5, reason: 'qi:earn:daily_login', createdAt: `${day}T03:00:00.000Z` })
const other = (day: string, id: string) => ({ id, qiDelta: -10, reason: 'qi:spend:card_use', createdAt: `${day}T05:00:00.000Z` })
const CATALOG = { earn: [{ code: 'daily_login', qi: 5, limit: 'daily', title: '', note: '' }], spend: [] }

describe('home v3 slice 3 — the rules', () => {
  it('a three-day streak not yet extended today: the badge and the line', () => {
    const wallet = { qi: 40, history: [login('2026-11-29'), other('2026-11-29', 'x'), login('2026-11-28'), login('2026-11-27')] }
    expect(qiFomo(wallet, 5, TODAY)).toEqual({ freeQi: 5, streak: 3, elementBonusReceived: false })
    // the same number the check-in screen computes
    expect(checkinStreak(wallet.history, TODAY)).toBe(3)
  })

  it('checked in today: nothing', () => {
    const wallet = { qi: 45, history: [login('2026-11-30'), login('2026-11-29')] }
    expect(qiFomo(wallet, 5, TODAY)).toEqual({ freeQi: null, streak: null, elementBonusReceived: false })
  })

  it('a broken streak or a new member: the badge only, no line', () => {
    expect(qiFomo({ qi: 10, history: [login('2026-11-27')] }, 5, TODAY)).toEqual({ freeQi: 5, streak: null, elementBonusReceived: false })
    expect(qiFomo({ qi: 0, history: [] }, 5, TODAY)).toEqual({ freeQi: 5, streak: null, elementBonusReceived: false })
  })

  it('an unreadable wallet or one without a history list: no line at all', () => {
    expect(qiFomo(null, 5, TODAY)).toBeNull()
    expect(qiFomo({ qi: 10 }, 5, TODAY)).toBeNull()
  })

  it('no catalog amount: no badge, the line still shows', () => {
    expect(dailyLoginQi(null)).toBeNull()
    expect(dailyLoginQi({ earn: [], spend: [] })).toBeNull()
    expect(dailyLoginQi({ earn: [{ code: 'daily_login', qi: 0 }] } as never)).toBeNull()
    expect(dailyLoginQi(CATALOG as never)).toBe(5)
    expect(qiFomo({ qi: 10, history: [login('2026-11-29')] }, null, TODAY)).toEqual({ freeQi: null, streak: 1, elementBonusReceived: false })
  })

  it('the wording is the design\'s', () => {
    expect(freeQiBadge(5)).toBe('+5 ฟรี')
    expect(freeQiBubble(5)).toBe('QI ฟรี +5 รอคุณอยู่')
    expect(streakLine(3)).toBe('เช็คอินมาแล้ว 3 วันติด อย่าให้ขาดวันนี้')
  })

  it('the streak rule is the check-in screen\'s, not a copy', () => {
    const rules = src('features/v2-home/fomo-qi.ts')
    expect(rules).toMatch(/import \{[^}]*checkedInToday[^}]*checkinStreak[^}]*\} from '@\/features\/v2-qi\/qi-model'/)
    expect(rules).not.toMatch(/function (streakFrom|checkinStreak|checkedInToday|dayBefore)/)
    expect(rules).not.toMatch(/daily_login['"]\s*&&|bangkokDay\(/)
  })
})

describe('home v3 slice 3 — the QI chip', () => {
  afterEach(cleanup)

  it('without free QI it is the round-1 chip, linking to the QI page', () => {
    render(<QiChip qi={40} />)
    expect(screen.getByTestId('home-qi-chip').getAttribute('href')).toBe('/v2/qi')
    expect(screen.queryByTestId('home-qi-free-badge')).toBeNull()
  })

  it('with free QI it wears the badge, and a tap opens the bubble to the check-in screen', () => {
    render(<QiChip qi={40} freeQi={5} />)
    expect(screen.getByTestId('home-qi-free-badge').textContent).toBe('+5 ฟรี')
    expect(screen.queryByTestId('home-qi-free-bubble')).toBeNull()
    fireEvent.click(screen.getByTestId('home-qi-chip'))
    const bubble = screen.getByTestId('home-qi-free-bubble')
    expect(bubble.textContent).toContain('QI ฟรี +5 รอคุณอยู่')
    expect(bubble.getAttribute('href')).toBe('/v2/qi/checkin')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('home-qi-free-bubble')).toBeNull()
    fireEvent.click(screen.getByTestId('home-qi-chip'))
    fireEvent.pointerDown(document.body)
    expect(screen.queryByTestId('home-qi-free-bubble')).toBeNull()
  })

  it('loading and unreadable stay as round 1 built them', () => {
    const a = render(<QiChip freeQi={5} />)
    expect(screen.getByTestId('home-qi-skeleton')).toBeTruthy()
    a.unmount()
    render(<QiChip qi={null} freeQi={5} />)
    expect(screen.queryByTestId('home-qi-chip')).toBeNull()
  })
})

describe('home v3 slice 3 — the streak line', () => {
  afterEach(cleanup)
  it('says the streak and opens the check-in screen', () => {
    render(<CheckinStreakLine streak={3} />)
    const line = screen.getByTestId('home-fomo-checkin')
    expect(line.textContent).toBe('เช็คอินมาแล้ว 3 วันติดอย่าให้ขาดวันนี้') // the words, then the pill
    expect(line.getAttribute('href')).toBe('/v2/qi/checkin')
  })

  it('is the design\'s strip in the goal colour; the three colours keep their meanings', () => {
    const strip = src('features/v2-home/components/FomoStrip.tsx')
    expect(strip).toMatch(/time: \{ ground: '#FFF4E0', border: '#FED799', accent: '#E88C15' \}/) // read off fomo-01
    expect(src('features/v2-home/components/CheckinStreakLine.tsx')).toMatch(/<FomoStrip tone="goal" /)
  })

  it('sits under the greeting, and only when the wallet says so', () => {
    const s = src('features/v2-home/components/V2HomeScreen.tsx')
    const greet = s.indexOf('<Greeting ')
    const line = s.indexOf('<CheckinStreakLine')
    const card = s.indexOf('<ScoreRingCard ')
    expect(greet).toBeGreaterThan(-1)
    expect(line).toBeGreaterThan(greet)
    expect(line).toBeLessThan(card)
    expect(s).toMatch(/strip === 'streak' && qiFomo\?\.streak \? <CheckinStreakLine streak=\{qiFomo\.streak\} \/> :/)
  })
})

describe('home v3 slice 3 — the wallet read', () => {
  let wallet: { ok: boolean; body: unknown }
  let catalog: { ok: boolean; body: unknown }
  const urls: string[] = []
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-30T10:00:00+07:00'))
    urls.length = 0
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(String(url))
      const r = String(url).startsWith('/api/qi-wallet') ? wallet : catalog
      return { ok: r.ok, status: r.ok ? 200 : 502, json: async () => r.body }
    }))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('reads the wallet as the check-in screen does, plus the catalog, and nothing that writes', async () => {
    wallet = { ok: true, body: { qi: 40, history: [login('2026-11-29'), login('2026-11-28')] } }
    catalog = { ok: true, body: CATALOG }
    const { result } = renderHook(() => useHomeQi(true))
    await waitFor(() => expect(result.current.qi).toBe(40))
    expect(result.current.fomo).toEqual({ freeQi: 5, streak: 2, elementBonusReceived: false })
    expect(urls.sort()).toEqual(['/api/qi-catalog', '/api/qi-wallet'])
    expect(src('features/v2-home/hooks/useHomeQi.ts')).not.toMatch(/qi-earn|method:\s*['"]POST/)
  })

  it('a failed wallet: no chip and no line', async () => {
    wallet = { ok: false, body: {} }
    catalog = { ok: true, body: CATALOG }
    const { result } = renderHook(() => useHomeQi(true))
    await waitFor(() => expect(result.current.qi).toBeNull())
    expect(result.current.fomo).toBeNull()
  })

  it('a failed catalog: the chip and the line, but no badge', async () => {
    wallet = { ok: true, body: { qi: 40, history: [login('2026-11-29')] } }
    catalog = { ok: false, body: {} }
    const { result } = renderHook(() => useHomeQi(true))
    await waitFor(() => expect(result.current.qi).toBe(40))
    expect(result.current.fomo).toEqual({ freeQi: null, streak: 1, elementBonusReceived: false })
  })

  it('waits for the user row', () => {
    renderHook(() => useHomeQi(false))
    expect(urls).toEqual([])
  })
})

import { greetingNameClass, nameColumns } from '@/features/v2-home/greeting-name'

describe('home v3 slice 3 — สวัสดีคุณ moves into the name line (owner, option ก)', () => {
  it('counts a Thai name by its letters, not its marks', () => {
    expect(nameColumns('มิลา')).toBe(3)
    expect(nameColumns('  ณัฐพงษ์  ')).toBe(5)
    expect(nameColumns('Natthaphon Srisawat')).toBe(19)
  })

  it('steps a long name down in size', () => {
    // slice 25: each size is the one at 414 px and wider; below that it follows the screen width
    expect(greetingNameClass('มิลา')).toBe('text-[length:clamp(20px,5.8vw,24px)] leading-8')
    expect(greetingNameClass('สมศักดิ์ ใจดีมากมาย')).toBe('text-[length:clamp(18px,4.85vw,20px)] leading-7')
    expect(greetingNameClass('ณัฐพงษ์ศักดิ์ ศรีวงศ์สวัสดิ์ (Nat)')).toBe('text-[length:clamp(16px,4.37vw,18px)] leading-[26px]')
  })

  it('the tools row has no label; the name line reads สวัสดีคุณ<name>, never truncated mid-name', () => {
    const s = src('features/v2-home/components/V2HomeScreen.tsx')
    const header = s.slice(s.indexOf('<header data-testid="home-header"'), s.indexOf('</header>'))
    expect(header).not.toMatch(/<p [^>]*truncate[^>]*>สวัสดีคุณ<\/p>/)
    expect(header).toMatch(/className=\{`line-clamp-3 break-words font-bold text-v3-navy \$\{greetingNameClass\(name\)\}`\}><span data-testid="greeting-hello" className="max-\[399px\]:hidden">สวัสดีคุณ<\/span><span data-testid="greeting-name-text" className="inline-block max-w-full">\{name\}<\/span>/)
    expect(header).toMatch(/justify-end gap-2">\s*<QiChip /)
  })
})
