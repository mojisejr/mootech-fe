// mumate-promo-popup-auth-001 slice 1 — the check-in popup is for a signed-in member who has not checked in
// today. Before this it read no sign-in state at all: an anonymous visitor on /v2 got it over the onboarding
// carousel, and its tap led to a screen that needs a login.
//
// Rules asserted here:
//   • opens only on a settled 'authed' — 'anon' never, 'loading' waits (a member back from LINE can sit in
//     'loading' ~17 s while identity is minted; useV2AuthGate slice 7b).
//   • reacts to status AND path — /v2/login sends a member on to /v2 with router.replace (no remount), so a
//     mount-only check would never see them.
//   • one GET /api/qi-wallet; checked in today (checkedInToday, the check-in screen's rule) → stays closed.
//     A failed wallet read opens it: the worst case is the behaviour that shipped before.
//   • unchanged: excluded paths, once per session, "ไม่แสดงอีกใน 7 วัน".
//
// The clock is fixed after the maintenance notice ends (mumate-maintenance-notice-001): before then the same
// component shows the notice instead, which scripts/maintenance-notice.test.tsx covers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'

const auth = vi.hoisted(() => ({ status: 'anon' as 'anon' | 'loading' | 'authed' }))
const nav = vi.hoisted(() => ({ pathname: '/v2', query: {} as Record<string, string>, isReady: true, push: vi.fn() }))

vi.mock('next/router', () => ({ useRouter: () => ({ pathname: nav.pathname, query: nav.query, isReady: nav.isReady, push: nav.push }) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/lib/auth/use-current-user', () => ({
  useCurrentUser: () => ({ userId: auth.status === 'authed' ? 'u-1' : '', status: auth.status }),
}))

import { PromoPopup } from '@/features/v2-home/components/PromoPopup'

const fetchMock = vi.fn()
const walletWith = (history: unknown[]) => ({ ok: true, json: async () => ({ qi: 10, history }) })
const AFTER_NOTICE = new Date('2026-10-12T12:00:00+07:00')
// built per test, after the clock is set, so "today" is the fixed clock's day
const checkedInToday = () => [{ id: 1, qiDelta: 5, reason: 'qi:earn:daily_login', createdAt: new Date().toISOString() }]
const checkedInYesterday = () => [
  { id: 1, qiDelta: 5, reason: 'qi:earn:daily_login', createdAt: new Date(Date.now() - 26 * 3600_000).toISOString() },
]

const popup = () => screen.queryByTestId('promo-popup-scrim')
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(1500) })
/** คำขอไปยัง endpoint หนึ่ง ๆ (fetch ตัวเดียวใช้ร่วมหลายเรื่องตั้งแต่ Home v3: wallet + โปรช่วงเวลา) */
const callsTo = (part: string) => fetchMock.mock.calls.filter((c: unknown[]) => String(c[0]).includes(part))

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(AFTER_NOTICE)
  auth.status = 'anon'
  nav.pathname = '/v2'
  nav.query = {}
  nav.isReady = true
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  window.localStorage.clear()
  window.sessionStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('PromoPopup — members only', () => {
  it('an anonymous visitor never sees it and no wallet is read', async () => {
    render(<PromoPopup />)
    await settle()
    expect(popup()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('opens for a signed-in member who has not checked in today', async () => {
    auth.status = 'authed'
    fetchMock.mockResolvedValue(walletWith(checkedInYesterday()))
    render(<PromoPopup />)
    await settle()
    expect(popup()).not.toBeNull()
    // Home v3 (2026-11-27): ตัดสินรอบละ 1 ครั้ง = อ่าน wallet 1 ครั้ง + อ่านโปรช่วงเวลา 1 ครั้ง (ไม่มีโปร → เช็กอินตามเดิม)
    expect(callsTo('/api/qi-wallet')).toHaveLength(1)
    expect(callsTo('/api/v2/limited-offer')).toHaveLength(1)
  })

  it('stays closed for a member who checked in today, and does not re-read on navigation', async () => {
    auth.status = 'authed'
    fetchMock.mockResolvedValue(walletWith(checkedInToday()))
    const { rerender } = render(<PromoPopup />)
    await settle()
    expect(popup()).toBeNull()
    nav.pathname = '/v2/qi'
    rerender(<PromoPopup />)
    await settle()
    expect(popup()).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2) // wallet + limited-offer ครั้งเดียว ไม่อ่านซ้ำเมื่อเปลี่ยนหน้า
  })

  it('a failed wallet read opens it (worst case = the behaviour before this change)', async () => {
    auth.status = 'authed'
    fetchMock.mockResolvedValue({ ok: false, status: 502, json: async () => ({ error: 'x' }) })
    render(<PromoPopup />)
    await settle()
    expect(popup()).not.toBeNull()
  })

  it('a wallet request that throws opens it too', async () => {
    auth.status = 'authed'
    fetchMock.mockRejectedValue(new Error('offline'))
    render(<PromoPopup />)
    await settle()
    expect(popup()).not.toBeNull()
  })

  it("waits through 'loading' and opens once identity settles to 'authed'", async () => {
    auth.status = 'loading'
    fetchMock.mockResolvedValue(walletWith([]))
    const { rerender } = render(<PromoPopup />)
    await settle()
    expect(popup()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    auth.status = 'authed'
    rerender(<PromoPopup />)
    await settle()
    expect(popup()).not.toBeNull()
  })

  it('a member signed in on /v2/login sees it after the client-side move to /v2', async () => {
    auth.status = 'authed'
    nav.pathname = '/v2/login'
    fetchMock.mockResolvedValue(walletWith([]))
    const { rerender } = render(<PromoPopup />)
    await settle()
    expect(popup()).toBeNull()
    nav.pathname = '/v2'
    rerender(<PromoPopup />)
    await settle()
    expect(popup()).not.toBeNull()
  })
})

describe('PromoPopup — unchanged rules', () => {
  it('"ไม่แสดงอีกใน 7 วัน" keeps it closed without reading the wallet', async () => {
    auth.status = 'authed'
    window.localStorage.setItem('mumate:promo-hidden-until', String(Date.now() + 86400_000))
    render(<PromoPopup />)
    await settle()
    expect(popup()).toBeNull()
    // slice 31: the Limited time offer is still asked for (the 7 days are the check-in popup's), the wallet is not
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/qi-wallet'))).toHaveLength(0)
  })

  it('opens once per session: closing it and navigating does not bring it back', async () => {
    auth.status = 'authed'
    fetchMock.mockResolvedValue(walletWith([]))
    const { rerender } = render(<PromoPopup />)
    await settle()
    act(() => { screen.getByTestId('promo-popup-close').click() })
    expect(popup()).toBeNull()
    nav.pathname = '/v2/qi'
    rerender(<PromoPopup />)
    await settle()
    expect(popup()).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2) // wallet + limited-offer อ่านครั้งเดียวต่อ session ไม่เด้งซ้ำ
  })

  it('an excluded path never opens it, even for a member', async () => {
    auth.status = 'authed'
    nav.pathname = '/v2/element-finder'
    render(<PromoPopup />)
    await settle()
    expect(popup()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Planner payment routes must never be covered by a promotion', () => {
  it.each(['/v2/shop/qrcode', '/v2/shop/result', '/v2/shop/checkout'])('does not request promotions at %s for any Planner pack, even with late hydration', async pathname => {
    auth.status = 'authed'
    nav.pathname = pathname
    nav.isReady = false
    const { rerender } = render(<PromoPopup />)
    await settle()
    expect(popup()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    nav.isReady = true
    for (const code of ['PLANNER_2027','PLANNER_2027_PLUS','PLANNER_2027_PRO']) {
      nav.query = { package_code: code }
      rerender(<PromoPopup />)
      await settle()
      expect(popup()).toBeNull()
      expect(screen.queryByTestId('promo-offer-scrim')).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    }
    expect(window.sessionStorage.getItem('mumate:promo-shown')).toBeNull()
  })

  it('clears an already-visible check-in on navigation into Planner QR', async () => {
    auth.status = 'authed'
    fetchMock.mockResolvedValue(walletWith([]))
    const { rerender } = render(<PromoPopup />)
    await settle()
    expect(popup()).not.toBeNull()
    nav.pathname = '/v2/shop/qrcode'
    nav.query = { package_code: 'PLANNER_2027' }
    rerender(<PromoPopup />)
    expect(popup()).toBeNull()
    await settle()
    expect(popup()).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('cancels an unresolved check-in decision when the buyer enters Planner QR', async () => {
    auth.status = 'authed'
    let resolveWallet!: (r: ReturnType<typeof walletWith>) => void
    fetchMock.mockImplementation((url: string) => url === '/api/qi-wallet'
      ? new Promise(resolve => { resolveWallet = resolve })
      : Promise.resolve({ ok: true, json: async () => ({ offer: null }) }))
    const { rerender } = render(<PromoPopup />)
    expect(callsTo('/api/qi-wallet')).toHaveLength(1)
    nav.pathname = '/v2/shop/qrcode'
    nav.query = { package_code: 'PLANNER_2027_PRO' }
    rerender(<PromoPopup />)
    resolveWallet(walletWith([]))
    await settle()
    expect(popup()).toBeNull()
    expect(window.sessionStorage.getItem('mumate:promo-shown')).toBeNull()
  })

  it('keeps the existing behavior for non-Planner payment screens', async () => {
    auth.status = 'authed'
    fetchMock.mockResolvedValue(walletWith([]))
    nav.pathname = '/v2/shop/qrcode'
    nav.query = { package_code: 'QI_200' }
    const { rerender } = render(<PromoPopup />)
    await settle()
    expect(popup()).not.toBeNull()
    expect(callsTo('/api/qi-wallet')).toHaveLength(1)
    nav.query = { package_code: 'PLANNER_2027' }
    rerender(<PromoPopup />)
    expect(popup()).toBeNull()
  })
})
