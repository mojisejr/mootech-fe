// The renewal offer's card in home's popup (owner-approved sample, the 7-day round): the sample's words around the
// server's prices, the member's own clock started only when the card is really shown, and never on a payment screen.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const nav = vi.hoisted(() => ({ pathname: '/v2', query: {} as Record<string, string>, push: vi.fn() }))
vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('next/router', () => ({ useRouter: () => ({ pathname: nav.pathname, query: nav.query, isReady: true, push: nav.push }) }))
// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image', () => ({ default: (p: { src: string; alt: string; 'data-testid'?: string }) => (p['data-testid'] ? <img src={p.src} alt={p.alt} data-testid={p['data-testid']} /> : null) }))
vi.mock('@/lib/auth/use-current-user', () => ({ useCurrentUser: () => ({ userId: 'u-1', status: 'authed' }) }))
vi.mock('@/lib/analytics/track', () => ({ track: () => ({ ok: true }) }))

import { PromoPopup, suppressRenewalOffer } from '@/features/v2-home/components/PromoPopup'
import { parseOffer } from '@/features/v2-home/limited-offer'

const NOW = new Date('2026-12-28T12:00:00+07:00')
const CASES = [
  { name: 'Mumate+', monthly: 'V2_PLUS_MONTHLY', yearly: 'V2_PLUS_YEARLY', tier: 'PLUS', list: 790, price: 553, month: 99, listText: '฿790', priceText: '฿553', monthText: '฿99' },
  { name: 'Mumate Pro', monthly: 'V2_PRO_MONTHLY', yearly: 'V2_PRO_YEARLY', tier: 'PRO', list: 1590, price: 1113, month: 199, listText: '฿1,590', priceText: '฿1,113', monthText: '฿199' },
]
type Case = (typeof CASES)[number]
const offerOf = (c: Case, started: boolean) => ({
  packageCode: c.yearly, tier: c.tier, name: c.name, period: 'รายปี', listBaht: c.list, priceBaht: c.price, percentOff: 30,
  endsAt: started ? new Date(NOW.getTime() + 15 * 60_000).toISOString() : null,
  href: `/v2/shop/checkout?package_code=${c.yearly}&code=RENEW_SAMPLE`,
  renewal: { started, daysLeft: 7, monthlyBaht: c.month, monthlyHref: `/v2/shop/checkout?package_code=${c.monthly}`, listHref: `/v2/shop/checkout?package_code=${c.yearly}` },
})

let read: unknown
let shown: unknown
let calls: string[]
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(1500) })
beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  nav.pathname = '/v2'
  nav.query = {}
  nav.push.mockClear()
  calls = []
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string }) => {
    const u = String(url)
    if (u.includes('/api/v2/limited-offer')) {
      calls.push(init?.method ?? 'GET')
      return { ok: true, json: async () => ({ offer: init?.method === 'PUT' ? shown : read }) }
    }
    if (u.includes('/api/qi-wallet')) return { ok: true, json: async () => ({ qi: 10, history: [] }) }
    return { ok: false, status: 404, json: async () => ({}) }
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

describe.each(CASES)('$name', (c) => {
  beforeEach(() => { read = offerOf(c, false); shown = offerOf(c, true) })

  it('shows the sample\'s card with the server\'s prices, after telling the server it is shown', async () => {
    render(<PromoPopup />)
    await settle()
    expect(calls).toEqual(['GET', 'PUT'])
    expect(screen.getByTestId('promo-offer-ribbon').textContent).toBe('เหลืออีก 7 วัน')
    expect(screen.getByTestId('promo-offer-title').textContent).toBe('ต่อรายปีลด 30%')
    expect(screen.getByTestId('promo-offer-keep').textContent).toBe('วันที่เหลืออยู่ไม่หาย บวกต่อท้ายให้')
    expect(screen.getByTestId('promo-offer-countdown').textContent).toMatch(/^(15:00|14:5\d)$/) // minutes and seconds, as in the sample
    expect(screen.getByTestId('promo-offer-yearly').textContent).toBe(`รายปี ลด 30%ใช้ต่ออีก 1 ปี${c.listText}${c.priceText}`)
    expect(screen.getByTestId('promo-offer-yearly-price').textContent).toBe(c.priceText)
    expect(screen.getByTestId('promo-offer-monthly').textContent).toBe(`รายเดือนราคาปกติ${c.monthText}`)
    expect(screen.getByTestId('promo-offer-buy').textContent).toBe(`ต่อรายปี ${c.priceText}`)
    expect(screen.getByTestId('promo-offer-later').textContent).toBe('ไว้ทีหลัง')
    expect(screen.getByTestId('promo-offer-close')).toBeTruthy()
    fireEvent.click(screen.getByTestId('promo-offer-buy'))
    expect(nav.push).toHaveBeenCalledWith(`/v2/shop/checkout?package_code=${c.yearly}&code=RENEW_SAMPLE`)
    expect(screen.queryByTestId('promo-offer-card')).toBeNull()
  })

  it('the monthly line leads to the monthly package at its normal price, with no code', async () => {
    render(<PromoPopup />)
    await settle()
    fireEvent.click(screen.getByTestId('promo-offer-monthly'))
    expect(nav.push).toHaveBeenCalledWith(`/v2/shop/checkout?package_code=${c.monthly}`)
  })

  it('on the last day the ribbon says so, instead of counting zero days', async () => {
    const lastDay = (started: boolean) => { const o = offerOf(c, started); return { ...o, renewal: { ...o.renewal, daysLeft: 0 } } }
    read = lastDay(false); shown = lastDay(true)
    render(<PromoPopup />)
    await settle()
    expect(screen.getByTestId('promo-offer-ribbon').textContent).toBe('วันสุดท้าย')
    expect(screen.getByTestId('promo-offer-title').textContent).toBe('ต่อรายปีลด 30%')
  })

  it('when the time runs out on screen: no discount is shown, and the way on is the normal price', async () => {
    render(<PromoPopup />)
    await settle()
    await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60_000) })
    expect(screen.getByTestId('promo-offer-card').getAttribute('data-state')).toBe('expired')
    expect(screen.getByTestId('promo-offer-ribbon').textContent).toBe('หมดเวลา')
    expect(screen.getByTestId('promo-offer-title').textContent).toBe('ส่วนลดหมดเวลาแล้ว')
    expect(screen.getByTestId('promo-offer-keep').textContent).toBe('ต่อราคาปกติได้ วันที่เหลือไม่หาย')
    expect(screen.getByTestId('promo-offer-yearly').textContent).toBe(`รายปีใช้ต่ออีก 1 ปี${c.listText}`)
    expect(screen.getByTestId('promo-offer-card').textContent).not.toContain(c.priceText)
    expect(screen.queryByTestId('promo-offer-buy')).toBeNull()
    expect(screen.getByTestId('promo-offer-later').textContent).toBe('ปิด')
    expect(screen.getByTestId('promo-offer-list-buy').textContent).toBe('ต่อราคาปกติ')
    fireEvent.click(screen.getByTestId('promo-offer-list-buy'))
    expect(nav.push).toHaveBeenCalledWith(`/v2/shop/checkout?package_code=${c.yearly}`)
  })

  it.each(['/v2/shop/checkout', '/v2/shop/qrcode', '/v2/shop/result'])('never on %s, for every package, and the clock is not started there', async (path) => {
    for (const pkg of ['V2_PLUS_MONTHLY', 'V2_PLUS_YEARLY', 'V2_PRO_MONTHLY', 'V2_PRO_YEARLY', 'QI_60', undefined]) {
      window.sessionStorage.clear()
      calls = []
      nav.pathname = path
      nav.query = pkg ? { package_code: pkg } : {}
      const view = render(<PromoPopup />)
      await settle()
      expect(screen.queryByTestId('promo-offer-card')).toBeNull()
      expect(calls).not.toContain('PUT')
      view.unmount()
    }
    expect(suppressRenewalOffer(path)).toBe(true)
    // not counted as seen: it comes up on the next page that is not a payment screen
    nav.pathname = '/v2'
    nav.query = {}
    render(<PromoPopup />)
    await settle()
    expect(screen.getByTestId('promo-offer-card')).toBeTruthy()
  })

  it('no card when the server does not confirm a running clock', async () => {
    shown = null
    render(<PromoPopup />)
    await settle()
    expect(screen.queryByTestId('promo-offer-card')).toBeNull()
    cleanup()
    window.sessionStorage.clear()
    shown = offerOf(c, false) // an answer without a started clock is not shown either
    render(<PromoPopup />)
    await settle()
    expect(screen.queryByTestId('promo-offer-card')).toBeNull()
  })
})

describe('offers that are not a renewal are untouched', () => {
  it('no "shown" call, and the card they had', async () => {
    read = { packageCode: 'V2_PRO_MONTHLY', tier: 'PRO', name: 'Mumate Pro', period: 'รายเดือน', listBaht: 199, priceBaht: 159, percentOff: 20, endsAt: new Date(NOW.getTime() + 3_600_000).toISOString(), href: '/v2/shop/checkout?package_code=V2_PRO_MONTHLY&code=BACK_SAMPLE' }
    render(<PromoPopup />)
    await settle()
    expect(calls).toEqual(['GET'])
    expect(screen.getByTestId('promo-offer-ribbon').textContent).toBe('เวลาจำกัด')
    expect(screen.getByTestId('promo-offer-title').textContent).toBe('ซื้อตอนนี้ลด 20%')
    expect(screen.getByTestId('promo-offer-buy').textContent).toBe('ซื้อเลย ลด 20%')
    expect(screen.queryByTestId('promo-offer-yearly')).toBeNull()
  })
  it('half a renewal part is no renewal part', () => {
    const base = offerOf(CASES[0], true)
    expect(parseOffer({ offer: base })?.renewal).toEqual(base.renewal)
    expect(parseOffer({ offer: { ...base, renewal: { ...base.renewal, monthlyHref: 'https://elsewhere.example/' } } })?.renewal).toBeUndefined()
    expect(parseOffer({ offer: { ...base, renewal: { started: true } } })?.renewal).toBeUndefined()
    expect(parseOffer({ offer: { ...base, renewal: undefined } })).not.toHaveProperty('renewal')
  })
})
