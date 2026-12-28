// The renewal offer (7-day round): a member whose bought monthly package is about to end is offered the yearly
// package of the same level, for their own 15 minutes — at the popup AND at the till, and never beside the comeback
// offer. Prices are the catalog's list prices with the real discount arithmetic (lib/discount/rules).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

type Row = { packageCode: string; expireAt: string }
type Quote = { id: string; userId: string; packageCode: string; codeId: string | null; expiresAt: Date; createdAt: Date }
const h = vi.hoisted(() => ({
  me: '',
  bought: {} as Record<string, Row[]>,
  held: {} as Record<string, unknown>,
  used: [] as unknown[],
  clock: new Map<string, Date>(),
  quotes: new Map<string, Quote>(),
}))
vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({ from: () => ({ innerJoin: () => ({ where: async () => h.bought[h.me] ?? [] }) }) }),
    execute: async () => h.used,
  },
}))
// the table is stood in for by a map with the same key (member + the day the package ends) and the same rule:
// the first start is kept
vi.mock('@/lib/v2/renewal-clock', () => ({
  readClock: vi.fn(async (u: string, e: string) => h.clock.get(`${u}|${e}`) ?? null),
  startClock: vi.fn(async (u: string, e: string, now: Date) => {
    if (!h.clock.has(`${u}|${e}`)) h.clock.set(`${u}|${e}`, now)
    return h.clock.get(`${u}|${e}`)
  }),
}))
vi.mock('@/lib/v2/resolve-user', () => ({
  resolveOptionalRouteMember: vi.fn(async () => h.me),
  resolveSessionUserId: vi.fn(async () => ({ ok: true, userId: h.me })),
}))
vi.mock('@/lib/discount/preview-flow', () => ({ priceFor: vi.fn() }))
vi.mock('@/lib/discount/repo', () => ({
  insertQuote: vi.fn(async (q: Omit<Quote, 'id' | 'createdAt'>) => {
    const id = `q-${h.quotes.size + 1}`
    h.quotes.set(id, { ...q, id, createdAt: new Date() })
    return id
  }),
  getQuote: vi.fn(async (id: string, userId: string) => {
    const q = h.quotes.get(id)
    return q && q.userId === userId ? q : null
  }),
}))
vi.mock('@/lib/planner/buyer', () => ({ resolveBuyer: vi.fn() }))
vi.mock('@/lib/planner/repo', () => ({ linkPayment: vi.fn(), payableOrder: vi.fn() }))
vi.mock('@/lib/payment/repo', () => ({
  readEntitlement: vi.fn(), decidePurchaseFor: vi.fn(async () => ({ allow: true })),
  getUserEmail: vi.fn(async () => 'member@example.test'), insertPendingReserved: vi.fn(async () => ({ ok: true, paymentId: 'p-1' })),
  attachChargeId: vi.fn(), abandonPending: vi.fn(), recordChargeFailure: vi.fn(),
}))

import { priceFor } from '@/lib/discount/preview-flow'
import { discountSatangFor } from '@/lib/discount/rules'
import { insertPendingReserved, readEntitlement } from '@/lib/payment/repo'
import { runChargeFlow } from '@/lib/payment/charge-flow'
import { decidePurchase } from '@/lib/payment/purchase-gate'
import { buildProvision, computeExpireDate, addDays } from '@/lib/payment/provision'
import { readClock, startClock } from '@/lib/v2/renewal-clock'
import { RENEWAL_CLOCK_MS, isRenewalCode, renewalFrom } from '@/lib/v2/renewal-offer'
import offerRoute from '@/pages/api/v2/limited-offer'
import previewRoute from '@/pages/api/v2/payment/preview'

const ME = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const CODE = 'RENEW_SAMPLE'
const BACK = 'BACK_SAMPLE'
const NOW = new Date('2026-12-28T12:00:00+07:00')
const ENDS = '2027-01-04' // 7 days left on 2026-12-28
const LIST: Record<string, number> = { V2_PLUS_MONTHLY: 9900, V2_PLUS_YEARLY: 79000, V2_PRO_MONTHLY: 19900, V2_PRO_YEARLY: 159000 }
const FREE = { tier: null, isPaid: false, expireAt: null, highestLiveTier: null, supersedeIds: [] }
const holds = (tier: 'PLUS' | 'PRO', expireAt = ENDS) => ({ tier, isPaid: true, expireAt, highestLiveTier: tier, supersedeIds: ['s-1'] })
const percent = (code: string | null) => (code === null ? 0 : isRenewalCode(code) ? 30 : 20)
const priced = (pkg: string, code: string | null) => {
  const listSatang = LIST[pkg]
  const discountSatang = code === null ? 0 : discountSatangFor(listSatang, {
    kind: 'PERCENT', value: percent(code), maxDiscountSatang: null, appliesTo: [], status: 'ACTIVE', startsAt: null, endsAt: null,
  })
  return {
    ok: true, packageCode: pkg, tierCode: pkg.includes('PRO') ? 'PRO' : 'PLUS', expire: pkg.endsWith('YEARLY') ? '1Y' : '1M', bufferDay: 0,
    listSatang, discountSatang, amountSatang: listSatang - discountSatang, vatSatang: 0, vatPercent: 0,
    code: code === null ? null : { id: `c-${code.toUpperCase()}`, code, endsAt: null, maxUsePerUser: 1 }, codeSpec: null,
  }
}

const saved = { ...process.env }
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  vi.clearAllMocks()
  h.me = ME
  h.bought = { [ME]: [{ packageCode: 'V2_PLUS_MONTHLY', expireAt: ENDS }] }
  h.held = { [ME]: holds('PLUS') }
  h.used = []
  h.clock.clear()
  h.quotes.clear()
  process.env.NEXTAUTH_URL = 'https://bazichart.mumate.co'
  process.env.RENEWAL_OFFER_CODE = CODE
  process.env.RENEWAL_OFFER_OPEN = 'on'
  for (const k of ['COMEBACK_OFFER_CODE', 'COMEBACK_OFFER_OPEN', 'LIMITED_OFFER_PACKAGE', 'LIMITED_OFFER_CODE', 'LIMITED_OFFER_OPEN']) delete process.env[k]
  vi.mocked(readEntitlement).mockImplementation(async (userId: string) => (h.held[userId] ?? FREE) as never)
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
const charge = vi.fn(async () => ({ chargeId: 'ch-1', status: 'pending' }))
const pay = (body: unknown) => call((q, s) => runChargeFlow(q, s, 'promptpay', charge as never), 'POST', body)
const read = async () => (await call(offerRoute, 'GET')).json.offer as Record<string, unknown> | null
const show = async () => (await call(offerRoute, 'PUT')).json.offer as Record<string, unknown> | null
const later = (minutes: number) => vi.setSystemTime(new Date(NOW.getTime() + minutes * 60_000))
const asMember = (userId: string, rows: Row[], held: unknown) => { h.me = userId; h.bought[userId] = rows; h.held[userId] = held }

describe('who is offered a renewal, and when', () => {
  const at = (iso: string, rows: Row[] = [{ packageCode: 'V2_PLUS_MONTHLY', expireAt: '2026-12-20' }]) => renewalFrom(rows, new Date(iso))
  it('a bought monthly package in its last 7 days, the last day included', () => {
    expect(at('2026-12-12T23:59:59+07:00')).toBeNull() // 8 days left
    expect(at('2026-12-13T00:00:00+07:00')).toMatchObject({ monthly: 'V2_PLUS_MONTHLY', yearly: 'V2_PLUS_YEARLY', tier: 'PLUS', daysLeft: 7 })
    expect(at('2026-12-20T23:59:59+07:00')).toMatchObject({ daysLeft: 0 })
    expect(at('2026-12-21T00:00:00+07:00')).toBeNull() // ended: that is the comeback offer's time
  })
  it('the same level only, and not a member who already holds a yearly package', () => {
    expect(at('2026-12-15T12:00:00+07:00', [{ packageCode: 'V2_PRO_MONTHLY', expireAt: '2026-12-20' }])).toMatchObject({ yearly: 'V2_PRO_YEARLY', tier: 'PRO' })
    expect(at('2026-12-15T12:00:00+07:00', [{ packageCode: 'V2_PLUS_YEARLY', expireAt: '2026-12-20' }])).toBeNull()
    expect(at('2026-12-15T12:00:00+07:00', [{ packageCode: 'V2_PLUS_MONTHLY', expireAt: '2026-12-20' }, { packageCode: 'V2_PLUS_YEARLY', expireAt: '2027-12-20' }])).toBeNull()
    expect(at('2026-12-15T12:00:00+07:00', [])).toBeNull()
  })
  it('not a member held longer or higher by something they did not buy', async () => {
    h.held[ME] = holds('PLUS', '2027-06-30')
    expect(await read()).toBeNull()
    h.held[ME] = holds('PRO')
    expect(await read()).toBeNull()
    h.held[ME] = FREE
    expect(await read()).toBeNull()
  })
})

describe.each([
  { name: 'Mumate+', monthly: 'V2_PLUS_MONTHLY', yearly: 'V2_PLUS_YEARLY', tier: 'PLUS' as const, list: 790, price: 553, month: 99 },
  { name: 'Mumate Pro', monthly: 'V2_PRO_MONTHLY', yearly: 'V2_PRO_YEARLY', tier: 'PRO' as const, list: 1590, price: 1113, month: 199 },
])('$name', ({ name, monthly, yearly, tier, list, price, month }) => {
  const body = (quoteId?: string) => ({ package_code: yearly, code: CODE, ...(quoteId ? { quote_id: quoteId } : {}) })
  beforeEach(() => asMember(ME, [{ packageCode: monthly, expireAt: ENDS }], holds(tier)))

  it('the amount in the pop-up = the amount at checkout = the amount sent to be charged', async () => {
    const offer = await show()
    expect(offer).toMatchObject({
      packageCode: yearly, name, period: 'รายปี', listBaht: list, priceBaht: price, percentOff: 30,
      endsAt: new Date(NOW.getTime() + RENEWAL_CLOCK_MS).toISOString(),
      href: `/v2/shop/checkout?package_code=${yearly}&code=${CODE}`,
      renewal: { started: true, daysLeft: 7, monthlyBaht: month, monthlyHref: `/v2/shop/checkout?package_code=${monthly}`, listHref: `/v2/shop/checkout?package_code=${yearly}` },
    })
    const preview = await call(previewRoute, 'POST', body())
    expect(preview).toMatchObject({ status: 200, json: { amountSatang: price * 100 } })
    await pay(body(preview.json.quoteId as string))
    expect(charge).toHaveBeenCalledTimes(1)
    expect(charge.mock.calls[0]).toMatchObject([{ amountSatang: price * 100, packageCode: yearly }])
    expect(vi.mocked(insertPendingReserved).mock.calls[0]).toMatchObject([{ amountSatang: price * 100, discountSatang: (list - price) * 100 }, { maxUsePerUser: 1 }])
  })

  it('a read never starts the clock; shown starts it once, and closing and reopening does not start it again', async () => {
    expect(await read()).toMatchObject({ priceBaht: price, endsAt: null, renewal: { started: false } })
    expect(startClock).not.toHaveBeenCalled()
    expect((await call(previewRoute, 'POST', body())).json.codeError).toBe('WINDOW') // not shown yet: nothing to redeem
    const first = (await show())?.endsAt
    later(6)
    expect((await show())?.endsAt).toBe(first)
    expect((await read())?.endsAt).toBe(first)
    expect(first).toBe(new Date(NOW.getTime() + RENEWAL_CLOCK_MS).toISOString())
  })

  it('after the time is up there is no discount: not in the pop-up, not at checkout, not at the charge', async () => {
    await show()
    later(15)
    expect(await read()).toBeNull()
    expect(await show()).toBeNull()
    expect(await call(previewRoute, 'POST', body())).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    expect(await pay(body('q-none'))).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    expect(charge).not.toHaveBeenCalled()
    expect(insertPendingReserved).not.toHaveBeenCalled()
    expect(await call(previewRoute, 'POST', { package_code: yearly })).toMatchObject({ status: 200, json: { amountSatang: list * 100 } })
  })

  it('grace: a member quoted before their clock ran out may pay that quote, until the quote itself ends', async () => {
    await show()
    later(14)
    const quoteId = (await call(previewRoute, 'POST', body())).json.quoteId as string
    later(16)
    await pay(body(quoteId))
    expect(charge.mock.calls[0]).toMatchObject([{ amountSatang: price * 100 }])
    charge.mockClear()
    later(29) // the quote of minute 14 has ended
    expect((await pay(body(quoteId))).status).toBeGreaterThanOrEqual(400)
    expect(charge).not.toHaveBeenCalled()
  })

  it('another member cannot use this member\'s offer, nor the quote this member was given', async () => {
    await show()
    const quoteId = (await call(previewRoute, 'POST', body())).json.quoteId as string
    // a free member with the link
    asMember(OTHER, [], FREE)
    expect(await call(previewRoute, 'POST', body())).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    expect(await pay(body(quoteId))).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    // a member who could be offered it too, but has not been shown it: their own clock has not started
    asMember(OTHER, [{ packageCode: monthly, expireAt: ENDS }], holds(tier))
    expect(await call(previewRoute, 'POST', body())).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    later(20) // and after the first member's time is up, their in-time quote is no grace for somebody else
    await startClock(OTHER, ENDS, new Date(NOW.getTime() - 60 * 60_000))
    expect(await pay(body(quoteId))).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    // on another package
    h.me = ME
    later(1)
    expect(await call(previewRoute, 'POST', { package_code: monthly, code: CODE })).toMatchObject({ status: 400, json: { codeError: 'NOT_APPLICABLE' } })
    expect(charge).not.toHaveBeenCalled()
  })

  it('it cannot be used twice', async () => {
    await show()
    h.used = [{}] // paid, or being paid for now
    expect(await read()).toBeNull()
    h.used = []
    // bought: the yearly package is now what they hold, so there is nothing to renew and the code is refused
    asMember(ME, [{ packageCode: monthly, expireAt: ENDS }, { packageCode: yearly, expireAt: '2028-01-04' }], holds(tier, '2028-01-04'))
    expect(await read()).toBeNull()
    expect(await show()).toBeNull()
    expect(await call(previewRoute, 'POST', body())).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    expect(await pay(body('q-1'))).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    expect(charge).not.toHaveBeenCalled()
  })

  it('the remaining days are added on to the end of the renewed package', () => {
    const today = '2026-12-28'
    const decision = decidePurchase({ current: holds(tier) as never, targetTier: tier, today })
    expect(decision).toEqual({ allow: true, carryOverDays: 7 })
    const { subscription } = buildProvision({
      userId: ME, paymentId: 'p-1', today, existingMemberPayment: null, carryOverDays: 7,
      quote: { packageCode: yearly, tierCode: tier, amountSatang: price * 100, vatSatang: 0, expire: { value: 1, unit: 'Y' }, bufferDay: 0 },
    })
    expect(subscription.expireAt).toBe(addDays(computeExpireDate(today, 0, { value: 1, unit: 'Y' }), 7))
    expect(subscription.expireAt).toBe('2028-01-04') // one year after the day the monthly package would have ended
  })
})

describe('beside the comeback offer', () => {
  beforeEach(() => { process.env.COMEBACK_OFFER_CODE = BACK; process.env.COMEBACK_OFFER_OPEN = 'on' })

  it('a member whose package has ended sees the comeback offer only, and the renewal code is refused for them', async () => {
    asMember(ME, [{ packageCode: 'V2_PLUS_MONTHLY', expireAt: '2026-12-27' }], FREE)
    expect(await read()).toMatchObject({ packageCode: 'V2_PLUS_MONTHLY', percentOff: 20, href: `/v2/shop/checkout?package_code=V2_PLUS_MONTHLY&code=${BACK}` })
    expect((await read())?.renewal).toBeUndefined()
    expect(await show()).toBeNull()
    expect(startClock).not.toHaveBeenCalled()
    for (const pkg of ['V2_PLUS_YEARLY', 'V2_PLUS_MONTHLY']) {
      expect(await call(previewRoute, 'POST', { package_code: pkg, code: CODE })).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
      expect(await pay({ package_code: pkg, code: CODE, quote_id: 'q-1' })).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    }
    expect(await call(previewRoute, 'POST', { package_code: 'V2_PLUS_MONTHLY', code: BACK })).toMatchObject({ status: 200, json: { amountSatang: 7920 } })
  })

  it('a member whose package is still running sees the renewal offer only, and the comeback code is refused for them', async () => {
    expect(await show()).toMatchObject({ packageCode: 'V2_PLUS_YEARLY', percentOff: 30, renewal: { started: true } })
    for (const pkg of ['V2_PLUS_YEARLY', 'V2_PLUS_MONTHLY']) {
      expect(await call(previewRoute, 'POST', { package_code: pkg, code: BACK })).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
      expect(await pay({ package_code: pkg, code: BACK, quote_id: 'q-1' })).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    }
    expect(charge).not.toHaveBeenCalled()
  })

  it('on the day the clock ran out no other promotion takes its place; the day after, the general offer answers again', async () => {
    Object.assign(process.env, { LIMITED_OFFER_PACKAGE: 'V2_PRO_MONTHLY', LIMITED_OFFER_CODE: 'GENERAL', LIMITED_OFFER_OPEN: 'on' })
    await show()
    later(15)
    expect(await read()).toBeNull()
    later(24 * 60)
    expect(await read()).toMatchObject({ packageCode: 'V2_PRO_MONTHLY' })
    expect((await read())?.renewal).toBeUndefined()
  })
})

describe('inert while the switch is unset', () => {
  it.each([undefined, '', 'off'])('RENEWAL_OFFER_OPEN=%s: no offer, no clock, and the code is refused', async (value) => {
    if (value === undefined) delete process.env.RENEWAL_OFFER_OPEN
    else process.env.RENEWAL_OFFER_OPEN = value
    expect(await read()).toBeNull()
    expect(await show()).toBeNull()
    expect(startClock).not.toHaveBeenCalled()
    expect(readClock).not.toHaveBeenCalled()
    expect(await call(previewRoute, 'POST', { package_code: 'V2_PLUS_YEARLY', code: CODE })).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    expect(await pay({ package_code: 'V2_PLUS_YEARLY', code: CODE, quote_id: 'q-1' })).toMatchObject({ status: 400, json: { codeError: 'WINDOW' } })
    expect(charge).not.toHaveBeenCalled()
  })
  it('with nothing of it set, the general offer and every other code behave as before', async () => {
    delete process.env.RENEWAL_OFFER_OPEN
    delete process.env.RENEWAL_OFFER_CODE
    Object.assign(process.env, { LIMITED_OFFER_PACKAGE: 'V2_PRO_MONTHLY', LIMITED_OFFER_CODE: 'GENERAL', LIMITED_OFFER_OPEN: 'on' })
    expect(await read()).toMatchObject({ packageCode: 'V2_PRO_MONTHLY', percentOff: 20 })
    expect((await call(previewRoute, 'POST', { package_code: 'V2_PLUS_YEARLY', code: 'OTHER20' })).status).toBe(200)
    expect((await call(previewRoute, 'POST', { package_code: 'V2_PLUS_YEARLY' })).status).toBe(200)
    expect(readClock).not.toHaveBeenCalled()
    expect(isRenewalCode('OTHER_RENEW_')).toBe(false)
  })
  it('a list of members opens it for them only', async () => {
    process.env.RENEWAL_OFFER_OPEN = OTHER
    expect(await show()).toBeNull()
    process.env.RENEWAL_OFFER_OPEN = `${OTHER},${ME}`
    expect(await show()).toMatchObject({ packageCode: 'V2_PLUS_YEARLY' })
  })
})
