// lib/planner/repo.ts — ฐานข้อมูลของคำสั่งซื้อ Planner. SERVER ONLY.
// "จ่ายแล้ว" ไม่ได้เก็บซ้ำในตารางนี้: ถามจาก v2_payment ทุกครั้ง (APPROVED และไม่ถูกคืนเงิน) ⇒ ไม่มีวันขัดกับแถวเงิน.
import { randomBytes } from 'node:crypto'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { db as defaultDb } from '@/lib/db'
import { plannerOrder, v2Payment } from '@/lib/db/schema'
import { MEMBER_CODE_ENDS_AT, PLANNER_PACKS, isPlannerPack } from './config'
import type { ValidPlannerForm } from './order-rules'

type Db = typeof defaultDb
export type PlannerOrder = typeof plannerOrder.$inferSelect

/** สร้างเล่มไม่สำเร็จกี่ครั้งจึงหยุดและให้คนดู */
export const MAX_ATTEMPTS = 3
/** เครื่องสร้างเล่มหายไปนานเท่านี้ = ถือว่าตาย ให้เครื่องอื่นหยิบต่อ (เล่มหนึ่งใช้ราว 5-7 นาที และรายงานทุกไม่กี่วินาที) */
export const LEASE_MINUTES = 20
const REVERSED = 'gateway_reversed' // lib/payment/repo.ts REVERSED_CODE (ไม่ import เพื่อกันวงวน)

const rowsOf = <T,>(r: unknown): T[] => (Array.isArray(r) ? r : ((r as { rows?: T[] }).rows ?? [])) as T[]

const paidExists = sql`EXISTS (SELECT 1 FROM v2_payment p WHERE p.id = ANY(planner_order.payment_ids)
  AND p.status = 'APPROVED' AND p.failure_code IS DISTINCT FROM ${REVERSED})`

/** สร้างใหม่ หรือแก้คำสั่งซื้อเดิมที่ยังไม่เคยกดจ่าย (กดย้อนกลับมาแก้แล้วยืนยันใหม่ ไม่เกิดแถวซ้ำ) */
export async function saveOrder(userId: string, form: ValidPlannerForm, existingId: string | null, db: Db = defaultDb): Promise<{ id: string; token: string }> {
  const ret = { id: plannerOrder.id, token: plannerOrder.token }
  if (existingId) {
    // 🔴 กดจ่ายไปแล้วห้ามแก้: QR ใบเดิมยังจ่ายได้ เล่มต้องตรงกับที่ยืนยันตอนจ่าย
    const upd = await db.update(plannerOrder).set(form)
      .where(and(eq(plannerOrder.id, existingId), eq(plannerOrder.userId, userId), sql`cardinality(${plannerOrder.paymentIds}) = 0`))
      .returning(ret)
    if (upd[0]) return upd[0]
  }
  const [row] = await db.insert(plannerOrder).values({ ...form, userId, token: randomBytes(24).toString('base64url') }).returning(ret)
  return row
}

/** คำสั่งซื้อของคนนี้ ตรงแพ็ก และยังไม่ได้จ่าย — ประตูก่อนเก็บเงิน */
export async function payableOrder(id: string, userId: string, packageCode: string, db: Db = defaultDb): Promise<'ok' | 'missing' | 'paid'> {
  const r = rowsOf<{ paid: boolean }>(await db.execute(sql`SELECT ${paidExists} AS paid FROM planner_order
    WHERE id = ${id}::uuid AND user_id = ${userId} AND package_code = ${packageCode}`))
  return !r[0] ? 'missing' : r[0].paid ? 'paid' : 'ok'
}

export async function linkPayment(id: string, paymentId: string, db: Db = defaultDb): Promise<void> {
  const r = await db.update(plannerOrder).set({ paymentIds: sql`array_append(${plannerOrder.paymentIds}, ${paymentId})` })
    .where(eq(plannerOrder.id, id)).returning({ id: plannerOrder.id })
  if (!r.length) throw new Error('planner order disappeared before the charge')
}

export async function orderByToken(token: string, db: Db = defaultDb): Promise<{ order: PlannerOrder; paid: boolean; payment: { orderId: string; amountSatang: number; method: string; createdAt: Date } | null } | null> {
  const [order] = await db.select().from(plannerOrder).where(eq(plannerOrder.token, token)).limit(1)
  if (!order) return null
  const payment = await settledPayment(order, db)
  return { order, paid: payment !== null, payment }
}

async function settledPayment(order: PlannerOrder, db: Db) {
  if (!order.paymentIds.length) return null
  const [p] = await db.select({ orderId: v2Payment.orderId, amountSatang: v2Payment.amountSatang, method: v2Payment.method, createdAt: v2Payment.createdAt })
    .from(v2Payment)
    .where(and(inArray(v2Payment.id, order.paymentIds), eq(v2Payment.status, 'APPROVED'), sql`${v2Payment.failureCode} IS DISTINCT FROM ${REVERSED}`))
    .orderBy(v2Payment.createdAt).limit(1)
  return p ?? null
}

/** เล่มที่คนนี้จ่ายแล้ว ใหม่สุดก่อน — "Planner ของฉัน" ในโปรไฟล์ (ทางกลับมาโหลดเล่มที่ไม่พึ่งอีเมล) */
export async function paidOrdersOf(userId: string, db: Db = defaultDb): Promise<{ token: string; coverName: string; theme: number; status: string; progress: number }[]> {
  return rowsOf<{ token: string; coverName: string; theme: number; status: string; progress: number }>(await db.execute(sql`SELECT token, cover_name AS "coverName", theme::int AS theme, status, progress
    FROM planner_order WHERE user_id = ${userId} AND ${paidExists} ORDER BY created_at DESC LIMIT 20`))
}

/** หน้า result ของระบบจ่ายเงินรู้แค่ charge/order → หาลิงก์หน้ารับเล่มของเจ้าของ */
export async function tokenForPayment(userId: string, ref: { charge?: string; order?: string }, db: Db = defaultDb): Promise<string | null> {
  if (!ref.charge && !ref.order) return null
  const r = rowsOf<{ token: string }>(await db.execute(sql`SELECT o.token FROM v2_payment p JOIN planner_order o ON p.id = ANY(o.payment_ids)
    WHERE p.user_id = ${userId} AND o.user_id = ${userId} AND p.status='APPROVED' AND p.failure_code IS DISTINCT FROM ${REVERSED} AND ${ref.charge ? sql`p.charge_id = ${ref.charge}` : sql`p.order_id = ${ref.order}`} LIMIT 1`))
  return r[0]?.token ?? null
}

// ตัดตัวที่อ่านสับสน (O/0 I/1/L) — ชุดและรูปแบบเดียวกับ createCouponBatch ของ bazi-sft-dataset ⇒ /ops จัดกลุ่มตาม prefix ให้เอง
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export function newMemberCode(sku: 'plus' | 'pro', days: number): string {
  const pick = () => { for (;;) { const b = randomBytes(1)[0]; if (b < 248) return CODE_ALPHABET[b % 31] } }
  return `PLN${sku.toUpperCase()}${days >= 365 ? '1Y' : '1M'}-${Array.from({ length: 8 }, pick).join('')}`
}

/**
 * โค้ดสมาชิกของคำสั่งซื้อนี้: ออกครั้งเดียว (ล็อกแถว) ใช้ได้ครั้งเดียว คนเดียว.
 * เป็นคูปอง "รับสิทธิ์" (activity_coupon) ไม่ใช่โค้ดส่วนลด — ลูกค้าจ่ายค่าสมาชิกรวมในแพ็กแล้ว จึงต้องแลกได้โดยไม่จ่ายเพิ่ม.
 */
export async function ensureMemberCode(orderId: string, db: Db = defaultDb): Promise<string> {
  return db.transaction(async (tx) => {
    const [o] = await tx.select({ code: plannerOrder.memberCode, pack: plannerOrder.packageCode }).from(plannerOrder).where(and(eq(plannerOrder.id, orderId), paidExists)).for('update')
    if (!o || !isPlannerPack(o.pack)) throw new Error('planner order not found')
    if (o.code) return o.code
    const { sku, days } = PLANNER_PACKS[o.pack].member
    const code = newMemberCode(sku, days)
    await tx.execute(sql`INSERT INTO activity_coupon (code, reward_kind, tier_sku, tier_days, max_use_total, max_use_per_user, ends_at, status)
      VALUES (${code}, 'tier', ${sku}, ${days}, 1, 1, ${MEMBER_CODE_ENDS_AT}::timestamptz, 'ACTIVE')`)
    await tx.update(plannerOrder).set({ memberCode: code }).where(eq(plannerOrder.id, orderId))
    return code
  })
}

// ── เครื่องสร้างเล่ม ────────────────────────────────────────────────────────────────────────────────
/** หยิบเล่มถัดไปที่จ่ายแล้ว เก่าสุดก่อน. SKIP LOCKED ⇒ หลายเครื่องหยิบพร้อมกันได้ ไม่ซ้ำเล่ม */
export async function claimNext(db: Db = defaultDb): Promise<PlannerOrder | null> {
  const stale = sql`(status = 'BUILDING' AND claimed_at < now() - make_interval(mins => ${LEASE_MINUTES}))`
  // เครื่องตายในครั้งสุดท้าย: ไม่มีใครมารายงาน fail ให้ จึงปิดตรงนี้
  const dead = rowsOf<{ id: string }>(await db.execute(sql`UPDATE planner_order SET status = 'FAILED', last_error = 'builder stopped responding' WHERE ${stale} AND attempts >= ${MAX_ATTEMPTS} RETURNING id`))
  for (const d of dead) console.error('[planner] build FAILED, needs a human', { order: d.id })
  const r = rowsOf<{ id: string }>(await db.execute(sql`UPDATE planner_order SET status = 'BUILDING', attempts = attempts + 1, claimed_at = now(), progress = 0
    WHERE id = (SELECT id FROM planner_order WHERE (status = 'NEW' OR ${stale}) AND attempts < ${MAX_ATTEMPTS} AND ${paidExists}
      ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id`))
  if (!r[0]) return null
  const [order] = await db.select().from(plannerOrder).where(eq(plannerOrder.id, r[0].id))
  return order
}

/** ทุกคำสั่งจากเครื่องสร้างต้องถือ attempt ปัจจุบัน — เครื่องที่หลุดไปแล้วกลับมาทีหลังเขียนทับไม่ได้ */
const held = (id: string, attempt: number) => and(eq(plannerOrder.id, id), eq(plannerOrder.attempts, attempt), eq(plannerOrder.status, 'BUILDING'))

export async function reportProgress(id: string, attempt: number, progress: number, db: Db = defaultDb): Promise<boolean> {
  const p = Math.max(0, Math.min(99, Math.round(progress) || 0))
  return (await db.update(plannerOrder).set({ progress: p, claimedAt: new Date() }).where(held(id, attempt)).returning({ id: plannerOrder.id })).length > 0
}
export async function markReady(id: string, attempt: number, pdfKey: string, db: Db = defaultDb): Promise<PlannerOrder | null> {
  const [o] = await db.update(plannerOrder).set({ status: 'READY', progress: 100, pdfKey, readyAt: new Date(), lastError: null }).where(held(id, attempt)).returning()
  return o ?? null
}
export async function markFailed(id: string, attempt: number, error: string, db: Db = defaultDb): Promise<'RETRY' | 'FAILED' | null> {
  const final = attempt >= MAX_ATTEMPTS
  const r = await db.update(plannerOrder).set({ status: final ? 'FAILED' : 'NEW', progress: 0, lastError: error.slice(0, 500) }).where(held(id, attempt)).returning({ id: plannerOrder.id })
  if (!r.length) return null
  if (final) console.error('[planner] build FAILED, needs a human', { order: id, error: error.slice(0, 200) })
  return final ? 'FAILED' : 'RETRY'
}

// ── อีเมล ──────────────────────────────────────────────────────────────────────────────────────────
/** จองสิทธิ์ส่ง 1 ฉบับ (สูงสุด 5 ฉบับ ห่างกัน 1 นาที) — กันกดส่งซ้ำจนกลายเป็นเครื่องยิงสแปม */
export async function reserveEmail(id: string, db: Db = defaultDb): Promise<boolean> {
  const r = await db.update(plannerOrder).set({ emailCount: sql`${plannerOrder.emailCount} + 1`, emailedAt: new Date() })
    .where(and(eq(plannerOrder.id, id), eq(plannerOrder.status, 'READY'), sql`${plannerOrder.emailCount} < 5`, sql`(${plannerOrder.emailedAt} IS NULL OR ${plannerOrder.emailedAt} < now() - interval '1 minute')`))
    .returning({ id: plannerOrder.id })
  return r.length > 0
}
export async function releaseEmail(id: string, db: Db = defaultDb): Promise<void> {
  await db.update(plannerOrder).set({ emailCount: sql`greatest(${plannerOrder.emailCount} - 1, 0)`, emailedAt: null }).where(eq(plannerOrder.id, id))
}
