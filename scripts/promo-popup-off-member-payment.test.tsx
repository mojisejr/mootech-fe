// Home's pop-up (the Limited time offer, or the daily check-in) never opens over the screens where a member is paying
// for Mumate+ or Mumate Pro: checkout, the QR code and the payment result. It opened there when one of them was the
// first page of a visit, because only the Planner packages were kept clear.
//
// Rules asserted here:
//   • on the three payment screens with a Mumate+ / Pro package: no pop-up, nothing read, nothing marked as seen,
//     so the pop-up still comes up on the next page that is not a payment screen
//   • the same while the query has not hydrated yet (the package is not known: treated as a payment in progress)
//   • a pop-up already open is taken down on the way into checkout
//   • unchanged: home and the package list show it; a Qi pack's payment screens behave as before
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'

const nav = vi.hoisted(() => ({ pathname: '/v2', query: {} as Record<string, string>, isReady: true, push: vi.fn() }))
vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('next/router', () => ({ useRouter: () => ({ pathname: nav.pathname, query: nav.query, isReady: nav.isReady, push: nav.push }) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/lib/auth/use-current-user', () => ({ useCurrentUser: () => ({ userId: 'u-1', status: 'authed' }) }))
vi.mock('@/lib/analytics/track', () => ({ track: () => ({ ok: true }) }))

import { PromoPopup, suppressMemberPaymentPromo } from '@/features/v2-home/components/PromoPopup'

const NOW = new Date('2026-12-29T12:00:00+07:00')
const PATHS = ['/v2/shop/checkout', '/v2/shop/qrcode', '/v2/shop/result']
const MEMBER_PACKAGES = ['V2_PLUS_MONTHLY', 'V2_PLUS_YEARLY', 'V2_PRO_MONTHLY', 'V2_PRO_YEARLY']
const OFFER = {
  packageCode: 'V2_PLUS_YEARLY', tier: 'PLUS', name: 'Mumate+', period: 'รายปี', listBaht: 790, priceBaht: 632, percentOff: 20,
  endsAt: new Date(NOW.getTime() + 3_600_000).toISOString(), href: '/v2/shop/checkout?package_code=V2_PLUS_YEARLY&code=SAMPLE',
}

let offer: unknown
const fetchMock = vi.fn()
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(1500) })
const offerCard = () => screen.queryByTestId('promo-offer-card')
const checkin = () => screen.queryByTestId('promo-popup-scrim')
const seen = () => window.sessionStorage.getItem('mumate:promo-shown')

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  nav.pathname = '/v2'
  nav.query = {}
  nav.isReady = true
  offer = null
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  fetchMock.mockReset()
  fetchMock.mockImplementation(async (url: string) => {
    const u = String(url)
    if (u.includes('/api/v2/limited-offer')) return { ok: true, json: async () => ({ offer }) }
    if (u.includes('/api/qi-wallet')) return { ok: true, json: async () => ({ qi: 10, history: [] }) }
    return { ok: false, status: 404, json: async () => ({}) }
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

describe.each(PATHS)('paying for Mumate+ or Pro at %s', (path) => {
  it.each(MEMBER_PACKAGES)('the Limited time offer does not open for %s, and comes up on the next page', async (pkg) => {
    offer = OFFER
    nav.pathname = path
    nav.query = { package_code: pkg }
    const view = render(<PromoPopup />)
    await settle()
    expect(offerCard()).toBeNull()
    expect(checkin()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(seen()).toBeNull()
    nav.pathname = '/v2'
    nav.query = {}
    view.rerender(<PromoPopup />)
    await settle()
    expect(offerCard()).not.toBeNull()
  })

  it.each(MEMBER_PACKAGES)('the check-in pop-up does not open for %s, and comes up on the next page', async (pkg) => {
    nav.pathname = path
    nav.query = { package_code: pkg }
    const view = render(<PromoPopup />)
    await settle()
    expect(checkin()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(seen()).toBeNull()
    nav.pathname = '/v2'
    nav.query = {}
    view.rerender(<PromoPopup />)
    await settle()
    expect(checkin()).not.toBeNull()
  })

  it('nothing opens while the query has not hydrated, nor once it names a member package', async () => {
    offer = OFFER
    nav.pathname = path
    nav.isReady = false
    const view = render(<PromoPopup />)
    await settle()
    expect(offerCard()).toBeNull()
    nav.isReady = true
    nav.query = { package_code: 'V2_PRO_YEARLY' }
    view.rerender(<PromoPopup />)
    await settle()
    expect(offerCard()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(seen()).toBeNull()
  })

  it('an offer already open is taken down on the way in', async () => {
    offer = OFFER
    const view = render(<PromoPopup />)
    await settle()
    expect(offerCard()).not.toBeNull()
    nav.pathname = path
    nav.query = { package_code: 'V2_PLUS_YEARLY', code: 'SAMPLE' }
    view.rerender(<PromoPopup />)
    expect(offerCard()).toBeNull()
    await settle()
    expect(offerCard()).toBeNull()
  })

  it('unchanged: a Qi pack paid for on the same screen keeps the pop-up it had', async () => {
    offer = OFFER
    nav.pathname = path
    nav.query = { package_code: 'QI_200' }
    render(<PromoPopup />)
    await settle()
    expect(offerCard()).not.toBeNull()
  })
})

describe('everywhere else is unchanged', () => {
  it.each(['/v2', '/v2/shop', '/v2/qi'])('the Limited time offer opens at %s', async (path) => {
    offer = OFFER
    nav.pathname = path
    render(<PromoPopup />)
    await settle()
    expect(offerCard()).not.toBeNull()
  })

  it('the check-in pop-up opens on home when there is no offer', async () => {
    render(<PromoPopup />)
    await settle()
    expect(checkin()).not.toBeNull()
    expect(offerCard()).toBeNull()
  })
})

describe('suppressMemberPaymentPromo', () => {
  it('true only on a payment screen, for a Mumate+ / Pro package or an unhydrated query', () => {
    for (const path of PATHS) {
      for (const pkg of MEMBER_PACKAGES) expect(suppressMemberPaymentPromo(path, pkg, true)).toBe(true)
      expect(suppressMemberPaymentPromo(path, undefined, false)).toBe(true)
      for (const other of ['QI_200', 'PLANNER_2027', '', undefined, ['V2_PRO_YEARLY']]) expect(suppressMemberPaymentPromo(path, other, true)).toBe(false)
    }
    for (const path of ['/v2', '/v2/shop', '/v2/shop/checkout/extra', '/planner/order']) {
      expect(suppressMemberPaymentPromo(path, 'V2_PRO_YEARLY', true)).toBe(false)
      expect(suppressMemberPaymentPromo(path, undefined, false)).toBe(false)
    }
  })
})
