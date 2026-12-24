// ผู้ซื้อ Planner ที่ยังไม่ล็อกอิน บน Postgres จริง (FK, ล็อกแถว). เลนปกติข้ามไฟล์นี้:
//   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/mumate_test npx vitest run scripts/planner-guest-db.test.ts
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ who: { ok: false, status: 401, error: 'not signed in' } as { ok: true; userId: string } | { ok: false; status: 401 | 404 | 409; error: string }, mismatch:false }))
vi.mock('@/lib/v2/resolve-user', () => ({ resolveSessionUserId: vi.fn(async () => h.who), memberCookieMismatch:()=>h.mismatch }))
vi.mock('@/lib/db', () => ({ db: {} }))

import { claimGuest, claimGuestOrder, isGuest, resolveBuyer } from '@/lib/planner/buyer'
import { paidOrdersOf, saveOrder } from '@/lib/planner/repo'

const TEST_URL = process.env.TEST_DATABASE_URL
const FORM = { packageCode: 'PLANNER_2027', theme: 1, coverName: 'มูมู่', deliveryEmail: 'a@example.test', birthDate: '1990-01-02', birthTime: null, sexAtBirth: 'female' } as const

describe.skipIf(!TEST_URL)('ซื้อก่อน ล็อกอินทีหลัง', () => {
  const client = postgres(TEST_URL as string, { prepare: false })
  const db = drizzle(client) as never
  const made: string[] = []
  const visit = (cookie?: string) => {
    const set: string[] = []
    const [name, value] = cookie?.split(';')[0].split(/=(.*)/s) ?? []
    return { set, req: { cookies: name ? { [name]: value } : {} } as never, res: { getHeader: () => undefined, setHeader: (_: string, v: string[]) => { set.push(...v) } } as never }
  }
  const member = async () => {
    const id = randomUUID(); made.push(id)
    await client`INSERT INTO "user" (user_id, create_at, update_at, login_at, dob, time, is_remember_time, result_code, place_name, is_refresh, share_img_profile_url)
      VALUES (${id}, '2026-12-22 00:00:00', '', '', '', '', false, '', '', false, '')`
    return id
  }
  const paidOrder = async (userId: string) => {
    const o = await saveOrder(userId, FORM, null, db), pay = randomUUID()
    await client`INSERT INTO v2_payment (id, user_id, charge_id, order_id, package_code, tier_code, amount_satang, vat_satang, expire, buffer_day, method, status)
      VALUES (${pay}, ${userId}, ${'t_' + pay}, ${pay.slice(0, 10)}, 'PLANNER_2027', 'BOOK', 79000, 0, '1D', 0, 'promptpay', 'APPROVED')`
    await client`UPDATE planner_order SET payment_ids = ARRAY[${pay}] WHERE id = ${o.id}`
    return o
  }
  const guest = async () => {
    const v = visit(), r = await resolveBuyer(v.req, v.res, { create: true }, db)
    if (!r.ok) throw new Error('no guest')
    made.push(r.userId)
    return { id: r.userId, cookie: v.set[0] }
  }

  beforeEach(() => { h.mismatch=false; process.env.NEXTAUTH_SECRET = 'test-secret'; h.who = { ok: false, status: 401, error: 'not signed in' } })
  afterAll(async () => {
    await client`DELETE FROM planner_order WHERE user_id = ANY(${made})`
    await client`DELETE FROM v2_payment WHERE user_id = ANY(${made})`
    await client`DELETE FROM "user" WHERE user_id = ANY(${made})`
    await client.end()
  })

  it('ออกผู้ซื้อชั่วคราวเฉพาะตอนที่อนุญาต และจำคนเดิมจากคุกกี้', async () => {
    const v = visit()
    expect(await resolveBuyer(v.req, v.res, {}, db)).toMatchObject({ ok: false, status: 401 })
    expect(v.set).toEqual([])
    const g = await guest()
    expect(g.cookie).toMatch(/HttpOnly/)
    expect(await isGuest(g.id, db)).toBe(true)
    const again = visit(g.cookie)
    expect(await resolveBuyer(again.req, again.res, {}, db)).toEqual({ ok: true, userId: g.id })
  })

  it('คุกกี้ที่ถูกแก้ใช้ไม่ได้', async () => {
    const g = await guest(), v = visit(g.cookie.replace('.planner-guest=', '.planner-guest=x'))
    expect((await resolveBuyer(v.req, v.res, {}, db)).ok).toBe(false)
  })

  it('ตัวตนกำกวมไม่กลายเป็นผู้ซื้อชั่วคราว', async () => {
    h.who = { ok: false, status: 409, error: 'identity is ambiguous' }
    const v = visit()
    expect(await resolveBuyer(v.req, v.res, { create: true }, db)).toMatchObject({ status: 409 })
  })

  it('ล็อกอินแล้วเล่มและแถวเงินย้ายเข้าบัญชี คุกกี้ถูกล้าง', async () => {
    const g = await guest(), o = await paidOrder(g.id), m = await member()
    h.who = { ok: true, userId: m }
    const v = visit(g.cookie)
    expect(await resolveBuyer(v.req, v.res, {}, db)).toEqual({ ok: true, userId: m })
    expect((await paidOrdersOf(m, db)).map((b) => b.token)).toEqual([o.token])
    expect((await client`SELECT count(*)::int AS n FROM v2_payment WHERE user_id = ${g.id}`)[0].n).toBe(0)
    expect(v.set[0]).toMatch(/Max-Age=0/)
  })

  it('stale member cookie cannot transfer guest orders into a mismatched session account',async()=>{
    const g=await guest(),o=await paidOrder(g.id),m=await member()
    h.who={ok:true,userId:m};h.mismatch=true
    const v=visit(g.cookie)
    expect(await resolveBuyer(v.req,v.res,{},db)).toMatchObject({ok:false,status:409})
    expect((await paidOrdersOf(g.id,db)).map(b=>b.token)).toEqual([o.token])
    expect(await paidOrdersOf(m,db)).toEqual([])
  })
  it('bearer claim moves only one paid order, leaves other guest book and denies second account',async()=>{
    const g=await guest(),one=await paidOrder(g.id),two=await paidOrder(g.id),m=await member(),other=await member()
    expect(await claimGuestOrder(one.id,g.id,m,db)).toBe(true)
    expect((await paidOrdersOf(m,db)).map(b=>b.token)).toEqual([one.token])
    expect((await paidOrdersOf(g.id,db)).map(b=>b.token)).toEqual([two.token])
    expect(await claimGuestOrder(one.id,g.id,other,db)).toBe(false)
    expect(await paidOrdersOf(other,db)).toEqual([])
    await client`UPDATE v2_payment SET failure_code='gateway_reversed' WHERE id = ANY((SELECT payment_ids FROM planner_order WHERE id = ${two.id})::text[])`
    expect(await claimGuestOrder(two.id,g.id,other,db)).toBe(false)
  })
  it('🔴 เล่มของสมาชิกจริงถูกดึงไปบัญชีอื่นไม่ได้', async () => {
    const owner = await member(), other = await member()
    await paidOrder(owner)
    expect(await claimGuest(owner, other, db)).toBe(false)
    expect(await paidOrdersOf(other, db)).toEqual([])
    expect(await paidOrdersOf(owner, db)).toHaveLength(1)
  })
})
