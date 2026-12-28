// Bug report 7 — the comeback offer: 7 days, the package that ended, and nobody else, at the popup AND at the till.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

const h = vi.hoisted(() => ({ rows: [] as Array<{ packageCode: string; expireAt: string }>, used: [] as unknown[] }))
vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({ from: () => ({ innerJoin: () => ({ where: async () => h.rows }) }) }),
    execute: async () => h.used,
  },
}))
vi.mock('@/lib/v2/resolve-user', () => ({
  resolveOptionalRouteMember: vi.fn(async () => ME),
  resolveSessionUserId: vi.fn(async () => ({ ok: true, userId: ME })),
}))
vi.mock('@/lib/discount/preview-flow', () => ({ priceFor: vi.fn() }))
vi.mock('@/lib/discount/repo', () => ({ insertQuote: vi.fn(async () => 'q-1'), getQuote: vi.fn() }))
vi.mock('@/lib/planner/buyer', () => ({ resolveBuyer: vi.fn() }))
vi.mock('@/lib/planner/repo', () => ({ linkPayment: vi.fn(), payableOrder: vi.fn() }))
vi.mock('@/lib/payment/repo', () => ({
  readEntitlement: vi.fn(), decidePurchaseFor: vi.fn(async () => ({ allow: true })),
  getUserEmail: vi.fn(), insertPendingReserved: vi.fn(), attachChargeId: vi.fn(), abandonPending: vi.fn(), recordChargeFailure: vi.fn(),
}))

import { priceFor } from '@/lib/discount/preview-flow'
import { insertQuote } from '@/lib/discount/repo'
import { insertPendingReserved, readEntitlement } from '@/lib/payment/repo'
import { runChargeFlow } from '@/lib/payment/charge-flow'
import { comebackFrom, comebackOffer, isComebackCode } from '@/lib/v2/comeback-offer'
import offerRoute from '@/pages/api/v2/limited-offer'
import previewRoute from '@/pages/api/v2/payment/preview'

const ME = '11111111-1111-4111-8111-111111111111'
const CODE = 'BACK_SAMPLE'
const NOW = new Date('2026-12-28T12:00:00+07:00')
const FREE = { tier: null, isPaid: false, expireAt: null, highestLiveTier: null, supersedeIds: [] }
const priced = (pkg: string, code: string | null) => ({
  ok: true, packageCode: pkg, tierCode: pkg.includes('PRO') ? 'PRO' : 'PLUS', expire: pkg.endsWith('YEARLY') ? '1Y' : '1M', bufferDay: 0,
  listSatang: 10000, discountSatang: code ? 2000 : 0, amountSatang: code ? 8000 : 10000, vatSatang: 0, vatPercent: 0,
  code: code ? { id: 'c-1', code, endsAt: null, maxUsePerUser: 1 } : null, codeSpec: null,
})

const saved = { ...process.env }
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  vi.clearAllMocks()
  h.rows = [{ packageCode: 'V2_PRO_YEARLY', expireAt: '2026-12-27' }]
  h.used = []
  process.env.NEXTAUTH_URL = 'https://bazichart.mumate.co'
  process.env.COMEBACK_OFFER_CODE = CODE
  process.env.COMEBACK_OFFER_OPEN = 'on'
  delete process.env.LIMITED_OFFER_PACKAGE
  delete process.env.LIMITED_OFFER_CODE
  delete process.env.LIMITED_OFFER_OPEN
  vi.mocked(readEntitlement).mockResolvedValue(FREE as never)
  vi.mocked(priceFor).mockImplementation(async (p, c) => priced(p, c) as never)
})
afterEach(() => { vi.useRealTimers(); process.env = { ...saved } })

async function call(handler: (q: NextApiRequest, s: NextApiResponse) => unknown, method: string, body?: unknown) {
  let status = 0
  let json: Record<string, unknown> = {}
  const res = { setHeader: () => res, status: (s: number) => { status = s; return res }, json: (b: never) => { json = b; return res } } as unknown as NextApiResponse
  await handler({ method, headers: {}, cookies: {}, query: {}, body } as unknown as NextApiRequest, res)
  return { status, json }
}

describe('the 7 days', () => {
  const at = (iso: string, expireAt = '2026-12-20') => comebackFrom([{ packageCode: 'V2_PLUS_MONTHLY', expireAt }], new Date(iso))
  it('starts the day after the last day, ends at Bangkok midnight after day 7', () => {
    expect(at('2026-12-20T23:59:59+07:00')).toBeNull()
    expect(at('2026-12-21T00:00:00+07:00')).toEqual({ packageCode: 'V2_PLUS_MONTHLY', endsAt: '2026-12-27T17:00:00.000Z' })
    expect(at('2026-12-27T23:59:59+07:00')).not.toBeNull()
    expect(at('2026-12-28T00:00:00+07:00')).toBeNull()
  })
  it('follows the package that ended last, and leaves out what is not one of the four', () => {
    expect(comebackFrom([{ packageCode: 'V2_PLUS_MONTHLY', expireAt: '2026-12-22' }, { packageCode: 'V2_PRO_MONTHLY', expireAt: '2026-12-26' }], NOW)?.packageCode).toBe('V2_PRO_MONTHLY')
    expect(comebackFrom([{ packageCode: 'COURSE_CALENDAR', expireAt: '2026-12-26' }], NOW)).toBeNull()
    expect(comebackFrom([], NOW)).toBeNull()
  })
})

describe('what home shows', () => {
  it.each(['V2_PLUS_MONTHLY', 'V2_PLUS_YEARLY', 'V2_PRO_MONTHLY', 'V2_PRO_YEARLY'])('%s: the same package, 20%% off, the member\'s own countdown', async (pkg) => {
    h.rows = [{ packageCode: pkg, expireAt: '2026-12-27' }]
    const { json } = await call(offerRoute, 'GET')
    expect(json.offer).toMatchObject({ packageCode: pkg, percentOff: 20, endsAt: '2027-01-03T17:00:00.000Z', href: `/v2/shop/checkout?package_code=${pkg}&code=${CODE}` })
  })
  it('not while paid, not once used, not when closed, not for a code without the guarded name', async () => {
    vi.mocked(readEntitlement).mockResolvedValue({ ...FREE, isPaid: true, tier: 'PRO' } as never)
    expect(await comebackOffer(ME, NOW)).toBeNull()
    vi.mocked(readEntitlement).mockResolvedValue(FREE as never)
    h.used = [{}]
    expect(await comebackOffer(ME, NOW)).toBeNull()
    h.used = []
    delete process.env.COMEBACK_OFFER_OPEN
    expect(await comebackOffer(ME, NOW)).toBeNull()
    process.env.COMEBACK_OFFER_OPEN = 'on'
    process.env.COMEBACK_OFFER_CODE = 'SAMPLE20'
    expect(await comebackOffer(ME, NOW)).toBeNull()
  })
  it('outside the window the general offer still answers', async () => {
    h.rows = [{ packageCode: 'V2_PRO_YEARLY', expireAt: '2026-11-01' }]
    Object.assign(process.env, { LIMITED_OFFER_PACKAGE: 'V2_PLUS_YEARLY', LIMITED_OFFER_CODE: 'GENERAL', LIMITED_OFFER_OPEN: 'on' })
    expect((await call(offerRoute, 'GET')).json.offer).toMatchObject({ packageCode: 'V2_PLUS_YEARLY' })
  })
})

describe('the till', () => {
  const charge = vi.fn()
  const pay = (body: unknown) => call((q, s) => runChargeFlow(q, s, 'promptpay', charge), 'POST', body)
  it('preview and charge refuse the code outside the window, on another package, and when the offer is closed', async () => {
    const refused = async (pkg: string, why: string) => {
      const body = { package_code: pkg, code: CODE.toLowerCase(), quote_id: 'q-1' }
      expect((await call(previewRoute, 'POST', body))).toMatchObject({ status: 400, json: { codeError: why } })
      expect(await pay(body)).toMatchObject({ status: 400, json: { codeError: why } })
    }
    await refused('V2_PLUS_YEARLY', 'NOT_APPLICABLE')
    h.rows = []
    await refused('V2_PRO_YEARLY', 'WINDOW')
    h.rows = [{ packageCode: 'V2_PRO_YEARLY', expireAt: '2026-12-27' }]
    delete process.env.COMEBACK_OFFER_OPEN
    delete process.env.COMEBACK_OFFER_CODE // the env gone does not free the code
    await refused('V2_PRO_YEARLY', 'WINDOW')
    expect(insertQuote).not.toHaveBeenCalled()
    expect(insertPendingReserved).not.toHaveBeenCalled()
    expect(charge).not.toHaveBeenCalled()
  })
  it('preview quotes it for the member it is for, and leaves every other code alone', async () => {
    expect(await call(previewRoute, 'POST', { package_code: 'V2_PRO_YEARLY', code: CODE })).toMatchObject({ status: 200, json: { amountSatang: 8000 } })
    h.rows = []
    expect((await call(previewRoute, 'POST', { package_code: 'V2_PRO_YEARLY', code: 'OTHER20' })).status).toBe(200)
    expect((await call(previewRoute, 'POST', { package_code: 'V2_PRO_YEARLY' })).status).toBe(200)
    expect(isComebackCode('OTHER_BACK_')).toBe(false)
  })
})
