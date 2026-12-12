// CIEL mumate-home-v3-001 slice 31, part 1 — the Limited time popup and the pill, made safe to open on production.
//
// 🔴 MUTANT CONTRACT (each line names the test that reddens when the fix is taken out):
//   LO1  limitedOfferFrom reads the code's end only as text again        → "the countdown's end survives a Date"
//   LO2  the offer route ignores LIMITED_OFFER_OPEN                       → "closed on production until named"
//   LO3  the offer route answers a member who holds Pro                   → "not for a member it would not move up"
//   LO4  the offer route answers a member who used the code               → "not for a member who used the code"
//   LO5  the offer route lets an edge cache keep a member's answer        → "nobody else's cache keeps it"
//   LO6  checkout stops loading before a link's code is tried             → "a link's code is tried before Pay"
//   LO7  sellsUp sells to a paid member whose tier has no name            → "sellsUp"
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { NextApiRequest, NextApiResponse } from 'next'

vi.mock('@/lib/db', () => ({ db: { execute: vi.fn(async () => []) } }))
vi.mock('@/lib/v2/resolve-user', () => ({ resolveOptionalRouteMember: vi.fn(async () => '') }))
vi.mock('@/lib/discount/preview-flow', () => ({ priceFor: vi.fn() }))
vi.mock('@/lib/payment/repo', () => ({ readEntitlement: vi.fn() }))

import { db } from '@/lib/db'
import { resolveOptionalRouteMember } from '@/lib/v2/resolve-user'
import { priceFor } from '@/lib/discount/preview-flow'
import { readEntitlement } from '@/lib/payment/repo'
import { limitedOfferFrom } from '@/features/v2-home/limited-offer'
import { releaseOpen } from '@/lib/release/parts'
import { sellsUp } from '@/lib/v2/limited-offer-member'
import { useCheckout } from '@/features/v2-shop/useCheckout'
import handler from '@/pages/api/v2/limited-offer'

const ME = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const END = new Date('2026-12-26T06:10:00+07:00')
const PRICED = {
  ok: true as const, tierCode: 'PRO', expire: '1M', listSatang: 19900, discountSatang: 10000, amountSatang: 9900,
  code: { id: 'code-1', endsAt: END },
}
const FREE = { tier: null, isPaid: false, expireAt: null, highestLiveTier: null }

describe('the countdown\'s end survives a Date', () => {
  it('LO1 — priceFor hands over the row, whose end is a Date: the offer keeps it as ISO text', () => {
    expect(limitedOfferFrom(PRICED, 'V2_PRO_MONTHLY', 'X')?.endsAt).toBe(END.toISOString())
    expect(limitedOfferFrom({ ...PRICED, code: { id: 'c', endsAt: '2027-01-31T17:00:00.000Z' } }, 'V2_PRO_MONTHLY', 'X')?.endsAt).toBe('2027-01-31T17:00:00.000Z')
    expect(limitedOfferFrom({ ...PRICED, code: { id: 'c', endsAt: null } }, 'V2_PRO_MONTHLY', 'X')?.endsAt).toBeNull()
    expect(limitedOfferFrom({ ...PRICED, code: { id: 'c', endsAt: new Date('nope') } }, 'V2_PRO_MONTHLY', 'X')?.endsAt).toBeNull()
  })
})

describe('sellsUp', () => {
  it('LO7 — free yes; Plus to Pro yes; Pro no; a paid member whose tier has no name no; the highest live tier counts', () => {
    expect(sellsUp(FREE, 'PRO')).toBe(true)
    expect(sellsUp({ isPaid: true, tier: 'PLUS', highestLiveTier: 'PLUS' }, 'PRO')).toBe(true)
    expect(sellsUp({ isPaid: true, tier: 'PRO', highestLiveTier: 'PRO' }, 'PRO')).toBe(false)
    expect(sellsUp({ isPaid: true, tier: null, highestLiveTier: null }, 'PRO')).toBe(false)
    expect(sellsUp({ isPaid: true, tier: 'PLUS', highestLiveTier: 'PRO' }, 'PRO')).toBe(false)
    expect(sellsUp(FREE, null)).toBe(true)
    expect(sellsUp({ isPaid: true, tier: 'PLUS', highestLiveTier: 'PLUS' }, null)).toBe(false)
  })
})

describe('LIMITED_OFFER_OPEN', () => {
  const prod = { NEXTAUTH_URL: 'https://bazichart.mumate.co' }
  it('unset: closed on production, open on staging; a list opens it for those members only', () => {
    expect(releaseOpen('limitedOffer', ME, prod)).toBe(false)
    expect(releaseOpen('limitedOffer', ME, { NEXTAUTH_URL: 'https://app.staging.mumate.co' })).toBe(true)
    expect(releaseOpen('limitedOffer', ME, { ...prod, LIMITED_OFFER_OPEN: ME })).toBe(true)
    expect(releaseOpen('limitedOffer', OTHER, { ...prod, LIMITED_OFFER_OPEN: ME })).toBe(false)
    expect(releaseOpen('limitedOffer', OTHER, { ...prod, LIMITED_OFFER_OPEN: 'on' })).toBe(true)
  })
})

function call() {
  const headers: Record<string, string> = {}
  let status = 0
  let body: unknown = null
  const res = {
    setHeader: (k: string, v: string) => { headers[k.toLowerCase()] = v },
    status: (s: number) => { status = s; return res },
    json: (b: unknown) => { body = b; return res },
  } as unknown as NextApiResponse
  const req = { method: 'GET', headers: {}, cookies: {} } as unknown as NextApiRequest
  return handler(req, res).then(() => ({ status, body: body as { offer: { priceBaht: number; endsAt: string | null } | null }, headers }))
}

describe('GET /api/v2/limited-offer', () => {
  const saved = { ...process.env }
  beforeEach(() => {
    process.env.NEXTAUTH_URL = 'https://bazichart.mumate.co'
    process.env.LIMITED_OFFER_PACKAGE = 'V2_PRO_MONTHLY'
    process.env.LIMITED_OFFER_CODE = 'SAMPLE100'
    process.env.LIMITED_OFFER_OPEN = ME
    vi.mocked(resolveOptionalRouteMember).mockResolvedValue(ME)
    vi.mocked(priceFor).mockResolvedValue(PRICED as never)
    vi.mocked(readEntitlement).mockResolvedValue(FREE as never)
    vi.mocked(db.execute).mockResolvedValue([] as never)
  })
  afterEach(() => { process.env = { ...saved } })

  it('answers the offer, with its end, to a free member it is open for', async () => {
    const r = await call()
    expect(r.status).toBe(200)
    expect(r.body.offer?.priceBaht).toBe(99)
    expect(r.body.offer?.endsAt).toBe(END.toISOString())
  })

  it('LO2 — closed on production until named: unset, or naming somebody else, is no offer', async () => {
    delete process.env.LIMITED_OFFER_OPEN
    expect((await call()).body.offer).toBeNull()
    process.env.LIMITED_OFFER_OPEN = OTHER
    expect((await call()).body.offer).toBeNull()
    vi.mocked(resolveOptionalRouteMember).mockResolvedValue('')
    process.env.LIMITED_OFFER_OPEN = 'on'
    expect((await call()).body.offer).toBeNull() // nobody signed in
  })

  it('LO3 — not for a member it would not move up', async () => {
    vi.mocked(readEntitlement).mockResolvedValue({ tier: 'PRO', isPaid: true, expireAt: '2027-01-10', highestLiveTier: 'PRO' } as never)
    expect((await call()).body.offer).toBeNull()
  })

  it('LO4 — not for a member who used the code', async () => {
    vi.mocked(db.execute).mockResolvedValue([{ '?column?': 1 }] as never)
    expect((await call()).body.offer).toBeNull()
  })

  it('LO5 — nobody else\'s cache keeps it', async () => {
    const r = await call()
    expect(r.headers['cache-control']).toMatch(/private/)
    expect(r.headers['cache-control']).not.toMatch(/s-maxage|public/)
  })

  it('no offer env: no offer, and nothing else is asked', async () => {
    delete process.env.LIMITED_OFFER_CODE
    vi.mocked(priceFor).mockClear()
    expect((await call()).body.offer).toBeNull()
    expect(priceFor).not.toHaveBeenCalled()
  })
})

describe('a link\'s code is tried before Pay', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('LO6 — the full-price quote arrives first, and the page stays loading until the code has answered', async () => {
    const FULL = { quoteId: 'q1', listSatang: 19900, discountSatang: 0, amountSatang: 19900, vatSatang: 1302, vatPercent: 7, codeApplied: null }
    const WITH = { ...FULL, quoteId: 'q2', discountSatang: 10000, amountSatang: 9900, codeApplied: 'SAMPLE100' }
    let letCodeAnswer: () => void = () => {}
    const codeAnswered = new Promise<void>((r) => { letCodeAnswer = r })
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: { body?: string }) => {
      const b = JSON.parse(init?.body ?? '{}') as { code?: string }
      if (b.code) await codeAnswered
      return { ok: true, json: async () => (b.code ? WITH : FULL) }
    }))
    const { result } = renderHook(() => useCheckout('V2_PRO_MONTHLY', 'SAMPLE100'))
    await waitFor(() => expect(result.current.quote?.amountSatang).toBe(19900))
    expect(result.current.loading).toBe(true)
    letCodeAnswer()
    await waitFor(() => expect(result.current.quote?.amountSatang).toBe(9900))
    await waitFor(() => expect(result.current.loading).toBe(false))
  })
})
