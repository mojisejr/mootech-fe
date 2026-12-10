// scripts/home-upgrade-pill.test.tsx — home's อัพเกรด -50% pill (Home v3 slice 34)
//
// 🔴 MUTANT CONTRACT:
//   U1  who sees it: a free member, or Plus when Pro is sold · never Pro, never a member whose tier is unknown
//   U2  gone when the offer is closed, unreadable or over, including one that ends while the page is open
//   U3  it goes to the popup's own checkout link and shows the server's own percent; the plain อัพเกรด steps aside
//   U4  nothing is asked of the server for a member who could never see it
//   U5  /v2 feeds it the live membership, and the popup reads the offer through the same function
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render as rtlRender, screen } from '@testing-library/react'
import { CookiesProvider } from 'react-cookie'

const tracks = vi.hoisted(() => [] as Array<[string, Record<string, unknown>]>)
vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('next/router', () => ({ useRouter: () => ({ pathname: '/v2', push: vi.fn() }) }))
vi.mock('next/link', () => ({ default: ({ href, children, onClick, ...rest }: { href: string; children: React.ReactNode; onClick?: (e: React.MouseEvent) => void }) => (
  <a href={href} {...rest} onClick={(e) => { onClick?.(e); e.preventDefault() }}>{children}</a>
) }))
vi.mock('@/lib/analytics/track', () => ({ track: (name: string, params: Record<string, unknown> = {}) => { tracks.push([name, params]); return { ok: true } } }))

import { HeaderTools } from '@/features/v2-shell/components/AppHeader'
import type { MembershipLike } from '@/features/v2-shell/header-badge'
import { useUpgradeOffer } from '@/features/v2-home/hooks/useUpgradeOffer'
import { limitedOfferFrom, parseOffer, type LimitedOffer } from '@/features/v2-home/limited-offer'
import { offerForMember } from '@/features/v2-home/upgrade-offer'

const render = (ui: React.ReactElement) => rtlRender(ui, { wrapper: ({ children }: { children: React.ReactNode }) => <CookiesProvider>{children}</CookiesProvider> })

const NOW = new Date('2026-12-20T12:00:00+07:00').getTime()
const HREF = '/v2/shop/checkout?package_code=V2_PRO_MONTHLY&code=SAMPLE'
const OFFER: LimitedOffer = { packageCode: 'V2_PRO_MONTHLY', tier: 'PRO', name: 'Mumate Pro', period: 'รายเดือน', listBaht: 199, priceBaht: 99, percentOff: 50, endsAt: new Date(NOW + 2 * 3_600_000).toISOString(), href: HREF }
const FREE: MembershipLike = { isPaid: false, tier: null }
const PLUS: MembershipLike = { isPaid: true, tier: 'PLUS' }
const PRO: MembershipLike = { isPaid: true, tier: 'PRO' }

describe('U1 · U2 who the offer is for', () => {
  it('a free member sees it; a Plus member sees it when Pro is what is sold', () => {
    expect(offerForMember(OFFER, FREE, NOW)).toBe(OFFER)
    expect(offerForMember(OFFER, PLUS, NOW)).toBe(OFFER)
  })
  it('🔴 a Pro member never sees it, so buying the offer takes it away', () => {
    expect(offerForMember(OFFER, PRO, NOW)).toBeNull()
  })
  it('🔴 a Plus member does not see an offer that sells Plus, or one that does not say what it sells', () => {
    expect(offerForMember({ ...OFFER, tier: 'PLUS' }, PLUS, NOW)).toBeNull()
    expect(offerForMember({ ...OFFER, tier: null }, PLUS, NOW)).toBeNull()
  })
  it('🔴 a member we cannot place sees nothing: still loading, failed read, paid with no name', () => {
    for (const m of [null, undefined, { isPaid: null }, { isPaid: null, tier: 'PLUS' as const }, { isPaid: true, tier: null }, { isPaid: true, tier: 'FREE' as const }]) {
      expect(offerForMember(OFFER, m, NOW)).toBeNull()
    }
  })
  it('🔴 no offer, or one that is over → nothing; an offer with no end stays', () => {
    expect(offerForMember(null, FREE, NOW)).toBeNull()
    const end = Date.parse(OFFER.endsAt as string)
    expect(offerForMember(OFFER, FREE, end - 1)).toBe(OFFER)
    expect(offerForMember(OFFER, FREE, end)).toBeNull()
    expect(offerForMember({ ...OFFER, endsAt: null }, FREE, end + 1)).not.toBeNull()
  })
  it('the server says which level the package gives, and the browser keeps only a level it knows', () => {
    const made = limitedOfferFrom({ tierCode: 'PRO', expire: '1M', listSatang: 19900, discountSatang: 10000, amountSatang: 9900, code: null }, 'V2_PRO_MONTHLY', 'SAMPLE')
    expect(made?.tier).toBe('PRO')
    expect(parseOffer({ offer: made })?.tier).toBe('PRO')
    expect(parseOffer({ offer: { ...OFFER, tier: 'GOLD' } })?.tier).toBeNull()
    expect(parseOffer({ offer: { ...OFFER, tier: undefined } })?.tier).toBeNull()
  })
})

/** the page's own wiring: membership → hook → header, as pages/v2/index.tsx and V2HomeScreen do it */
function Home({ m }: { m: MembershipLike | null }) {
  const o = useUpgradeOffer(m)
  return <HeaderTools membership={m} upgradeOffer={o ? { percentOff: o.percentOff, href: o.href } : null} />
}

describe('the pill on home', () => {
  let answer: () => unknown
  const asked = () => (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([u]) => String(u).includes('/api/v2/limited-offer')).length
  const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(50) })
  const pill = () => screen.queryByTestId('header-upgrade-offer')

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    answer = () => ({ ok: true, json: async () => ({ offer: OFFER }) })
    vi.stubGlobal('fetch', vi.fn(async (u: string) => (String(u).includes('/api/v2/limited-offer') ? answer() : { ok: false, status: 404, json: async () => ({}) })))
  })
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); tracks.length = 0 })

  it('🔴 U3 a free member: the popup\'s link, the server\'s percent, and one อัพเกรด only', async () => {
    render(<Home m={FREE} />)
    expect(screen.getByTestId('header-upgrade')).toBeTruthy() // until the offer is read, the header is as before
    await settle()
    expect(pill()?.getAttribute('href')).toBe(HREF)
    expect(pill()?.getAttribute('aria-label')).toBe('อัพเกรด ลด 50%')
    expect(screen.getByTestId('header-upgrade-off').textContent).toBe('-50%')
    expect(screen.queryByTestId('header-upgrade')).toBeNull()
    expect(screen.getByTestId('header-avatar').getAttribute('href')).toBe('/v2/account')
  })

  it('U3 the percent is never written by hand; a discount that rounds to 0 draws no badge', async () => {
    answer = () => ({ ok: true, json: async () => ({ offer: { ...OFFER, priceBaht: 139, percentOff: 30 } }) })
    const a = render(<Home m={FREE} />)
    await settle()
    expect(screen.getByTestId('header-upgrade-off').textContent).toBe('-30%')
    a.unmount()
    answer = () => ({ ok: true, json: async () => ({ offer: { ...OFFER, percentOff: 0 } }) })
    render(<Home m={FREE} />)
    await settle()
    expect(pill()).toBeTruthy()
    expect(screen.queryByTestId('header-upgrade-off')).toBeNull()
  })

  it('U1 a Plus member keeps the PLUS badge beside the pill', async () => {
    render(<Home m={PLUS} />)
    await settle()
    expect(pill()).toBeTruthy()
    expect(screen.getByTestId('header-tier').textContent).toBe('PLUS')
  })

  it('🔴 U1 · U4 Pro, unknown and loading: no pill, and the server is not asked', async () => {
    for (const m of [PRO, { isPaid: true, tier: null }, { isPaid: null }, null]) {
      const r = render(<Home m={m} />)
      await settle()
      expect(pill()).toBeNull()
      r.unmount()
    }
    expect(asked()).toBe(0)
  })

  it('🔴 U1 a member who turns Pro on the page loses the pill at once', async () => {
    const r = render(<Home m={FREE} />)
    await settle()
    expect(pill()).toBeTruthy()
    r.rerender(<Home m={PRO} />)
    expect(pill()).toBeNull()
  })

  it('🔴 U2 closed, failed or unreadable → no pill, and the plain อัพเกรด stays', async () => {
    const closed = [
      () => ({ ok: true, json: async () => ({ offer: null }) }),
      () => ({ ok: false, status: 502, json: async () => ({ offer: OFFER }) }),
      () => ({ ok: true, json: async () => { throw new Error('not json') } }),
      () => { throw new Error('offline') },
    ]
    for (const c of closed) {
      answer = c
      const r = render(<Home m={FREE} />)
      await settle()
      expect(pill()).toBeNull()
      expect(screen.getByTestId('header-upgrade')).toBeTruthy()
      r.unmount()
    }
  })

  it('🔴 U2 it leaves by itself when the offer ends, even hours later', async () => {
    render(<Home m={FREE} />)
    await settle()
    await act(async () => { await vi.advanceTimersByTimeAsync(2 * 3_600_000 - 1000) })
    expect(pill()).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(pill()).toBeNull()
  })

  it('🔴 U2 a phone that slept past the end shows no pill when it wakes', async () => {
    render(<Home m={FREE} />)
    await settle()
    expect(pill()).toBeTruthy()
    vi.setSystemTime(NOW + 5 * 3_600_000) // the clock moved, no timer ran
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(pill()).toBeNull()
  })
})

describe('U3 · U5 the wiring', () => {
  const code = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('the tap is counted with the offer\'s code and apart from the popup\'s buttons', async () => {
    const { V2HomeScreen } = await import('@/features/v2-home/components/V2HomeScreen')
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })))
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
    render(<V2HomeScreen greeting={{ name: 'มิลา' }} mascotCharacter="/x.webp" onLogout={() => {}} fortune={null} fortuneLoading={false} membership={FREE} upgradeOffer={OFFER} loading={{ profile: false, mascot: false }} element={{ elementTh: null, strengthLabel: null }} qi={null} />)
    fireEvent.click(screen.getByTestId('header-upgrade-offer'))
    expect(tracks).toContainEqual(['promo_offer_click', { offer: 'V2_PRO_MONTHLY', action: 'home_pill' }])
    expect(tracks.some(([n]) => n === 'promo_offer_buy')).toBe(false)
    cleanup()
    vi.unstubAllGlobals()
  })

  it('🔴 /v2 hands the hook the live membership, and nothing while it is loading', () => {
    const page = code('pages/v2/index.tsx')
    expect(page).toContain('useUpgradeOffer(loading.profile ? null : profile)')
    expect(page).toContain('upgradeOffer={upgradeOffer}')
  })

  it('🔴 the popup and the pill read the offer through one function', () => {
    for (const f of ['features/v2-home/components/PromoPopup.tsx', 'features/v2-home/hooks/useUpgradeOffer.ts']) {
      expect(code(f)).toContain('readLimitedOffer()')
      expect(code(f)).not.toContain('LIMITED_OFFER_HREF')
    }
  })
})
