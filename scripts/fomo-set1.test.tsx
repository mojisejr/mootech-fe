// @vitest-environment jsdom
// FOMO set 1 (plan slice 8) — Figma FOMO page 55755:7253, notes 07 and 08.
//
// Pins:
//   07 · เซียมซี's shake button says "เสี่ยงฟรีวันนี้" while today's limited free pool has a draw, and the real
//        price once the next draw costs QI; PRO (unlimited), a credit or an unread quota keep the plain labels.
//        The result screen's draw-again button no longer says "· 10 QI" to everyone.
//   08 · The check-in card header on the account screen and on /v2/qi/checkin says
//        "เช็คอิน N วันติด อย่าให้ขาดวันนี้" while a streak of 2+ days is alive and today is unclaimed.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { againDrawLabel, freeDrawToday, introDrawLabel, FREE_DRAW_LABEL, INTRO_LABEL, AGAIN_LABEL } from '@/features/v2-fortune/siamsi-draw-label'
import { checkinHeader, CHECKIN_TITLE } from '@/features/v2-qi/checkin-header'
import type { CardQuota } from '@/pages/api/v2/card-quota'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

const FREE: CardQuota = { nextSource: 'free', cost: 0, freeRemaining: 1, affordable: true }
const PLUS_LEFT: CardQuota = { nextSource: 'free', cost: 0, freeRemaining: 7, affordable: true }
const PRO: CardQuota = { nextSource: 'free', cost: 0, freeRemaining: -1, affordable: true }
const PAID: CardQuota = { nextSource: 'qi', cost: 10, freeRemaining: 0, affordable: true }
const BROKE: CardQuota = { nextSource: null, cost: 10, freeRemaining: 0, affordable: false }
const CREDIT: CardQuota = { nextSource: 'credit', cost: 0, freeRemaining: 0, affordable: true }
const ENGINE_DOWN: CardQuota = { nextSource: null, cost: 0, freeRemaining: 0, affordable: true }

describe('07 · เซียมซี draw labels', () => {
  it('free draw left today (FREE 1/day, PLUS 10/day) → เสี่ยงฟรีวันนี้ on both buttons', () => {
    for (const q of [FREE, PLUS_LEFT]) {
      expect(freeDrawToday(q)).toBe(true)
      expect(introDrawLabel(q)).toBe(FREE_DRAW_LABEL)
      expect(againDrawLabel(q)).toBe(FREE_DRAW_LABEL)
    }
    expect(FREE_DRAW_LABEL).toBe('เสี่ยงฟรีวันนี้')
  })

  it('next draw costs QI → the real price, also when the member has too little', () => {
    expect(introDrawLabel(PAID)).toBe('เสี่ยงอีกครั้ง · 10 QI')
    expect(againDrawLabel(PAID)).toBe('เสี่ยงอีกครั้ง · 10 QI')
    expect(againDrawLabel({ ...PAID, cost: 12 })).toBe('เสี่ยงอีกครั้ง · 12 QI')
    expect(introDrawLabel(BROKE)).toBe('เสี่ยงอีกครั้ง · 10 QI')
  })

  it('PRO, a credit, an engine outage or no reading keep the plain labels — never a promised free draw', () => {
    for (const q of [PRO, CREDIT, ENGINE_DOWN, null, undefined]) {
      expect(freeDrawToday(q)).toBe(false)
      expect(introDrawLabel(q)).toBe(INTRO_LABEL)
      expect(againDrawLabel(q)).toBe(AGAIN_LABEL)
    }
  })

  it('the page reads /api/v2/card-quota and no longer hard-codes the price on the draw-again button', () => {
    const page = src('pages/v2/fortune/sage.tsx')
    expect(page).toContain('fetch("/api/v2/card-quota")')
    expect(page).toContain('introDrawLabel(quota)')
    expect(page).toContain('againDrawLabel(quota)')
    expect(page).not.toContain('เสี่ยงอีกครั้ง · 10 QI')
  })
})

describe('08 · check-in card header', () => {
  it('streak 2+ and today unclaimed → the design wording with the count', () => {
    expect(checkinHeader(2, false)).toBe('เช็คอิน 2 วันติด อย่าให้ขาดวันนี้')
    expect(checkinHeader(3, false)).toBe('เช็คอิน 3 วันติด อย่าให้ขาดวันนี้')
  })

  it('already checked in, a one-day streak, or no streak → the card keeps its name', () => {
    expect(checkinHeader(3, true)).toBe(CHECKIN_TITLE)
    expect(checkinHeader(1, false)).toBe(CHECKIN_TITLE)
    expect(checkinHeader(0, false)).toBe(CHECKIN_TITLE)
    expect(CHECKIN_TITLE).toBe('เช็คอินต่อเนื่อง')
  })

  it('both screens draw the header from the same helper and the same streak/done values', () => {
    const acct = src('features/v2-account/components/AccountScreen.tsx')
    expect(acct).toContain('data-testid="account-checkin-title"')
    expect(acct).toContain('{checkinHeader(streak, done)}')
    expect(acct).toContain('const done = checkedInToday(history, today)')
    expect(acct).toContain('const streak = checkinStreak(history, today)')
    const qi = src('features/v2-qi/components/QiCheckinScreen.tsx')
    expect(qi).toContain('data-testid="qi-checkin-title"')
    expect(qi).toContain('{checkinHeader(streak, done)}')
  })
})

// ── the เซียมซี page itself, rendered ────────────────────────────────────────────────────────────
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

const CARD = { no: 6, name: 'ฮั่นเจ็งหลีตีกลอง', category: 'ดี', overall: 'ภาพรวมดี' }
let quotaSeq: CardQuota[] = []
const fetchMock = vi.fn(async (url: string) => {
  const u = String(url)
  if (u.includes('/api/v2/card-quota')) {
    const q = quotaSeq.length > 1 ? quotaSeq.shift()! : quotaSeq[0]
    return { ok: true, status: 200, json: async () => q }
  }
  if (u.includes('/api/fortune/sage')) return { ok: true, status: 200, json: async () => ({ card: CARD, question: null, qi: { source: 'free', cost: 0 } }) }
  return { ok: true, status: 200, json: async () => ({}) }
})
vi.stubGlobal('fetch', fetchMock)

import FortuneSagePage from '@/pages/v2/fortune/sage'

beforeEach(() => { quotaSeq = []; fetchMock.mockClear(); try { localStorage.clear() } catch { /* cooldown per case */ } })
afterEach(() => cleanup())

describe('07 · rendered on /v2/fortune/sage', () => {
  it('a FREE member with today\'s draw unused sees เสี่ยงฟรีวันนี้; after the draw the again button shows the price', async () => {
    quotaSeq = [FREE, FREE, PAID]
    render(<FortuneSagePage />)
    await waitFor(() => expect(screen.getByTestId('sage-draw').textContent).toBe('เสี่ยงฟรีวันนี้'))
    fireEvent.click(screen.getByTestId('sage-draw'))
    await waitFor(() => expect(screen.getByTestId('sage-again').textContent).toContain('เสี่ยงอีกครั้ง · 10 QI'))
  })

  it('an unreadable quota keeps กดเพื่อเสี่ยงทาย', async () => {
    quotaSeq = [ENGINE_DOWN]
    render(<FortuneSagePage />)
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/api/v2/card-quota'))).toBe(true))
    expect(screen.getByTestId('sage-draw').textContent).toBe('กดเพื่อเสี่ยงทาย')
  })
})
