// lib/planner/buyer.ts — ใครกำลังซื้อ Planner. SERVER ONLY.
// ซื้อได้โดยไม่ล็อกอิน (เอ็ม 2026-12-22): แถวเงินทุกแถวต้องมีเจ้าของใน "user" (FK) จึงออกแถวชั่วคราวให้ผู้ซื้อ
// แล้วจำด้วยคุกกี้ httpOnly ที่เซ็นแล้ว. ล็อกอินเมื่อไหร่ คำสั่งซื้อและแถวเงินทั้งหมดย้ายเข้าบัญชีจริง (claimGuest).
// 🔴 แถวชั่วคราวใช้ได้เฉพาะเลน Planner: route อื่นอ่านตัวตนจาก resolveSessionUserId ซึ่งไม่รู้จักคุกกี้นี้.
import { randomUUID } from 'node:crypto'
import type { NextApiRequest, NextApiResponse } from 'next'
import { and, eq, inArray, notInArray, sql } from 'drizzle-orm'
import { db as defaultDb } from '@/lib/db'
import { discountRedemption, paymentQuote, plannerOrder, user, v2Payment } from '@/lib/db/schema'
import { appendSetCookie, isSecureDeploy } from '@/lib/auth/liff-carry'
import { signMemberSeal, verifyMemberSeal } from '@/lib/auth/member-seal'
import { memberCookieMismatch, resolveSessionUserId, type ResolvedIdentity } from '@/lib/v2/resolve-user'

type Db = typeof defaultDb
/** user.account_name ของแถวชั่วคราว — ตัวแยกจากสมาชิกจริง */
export const GUEST_MARK = 'planner-guest'
const TTL = 180 * 24 * 60 * 60

const cookieName = () => `${isSecureDeploy() ? '__Secure-' : ''}mumate.planner-guest`
// กุญแจคนละดอกกับตราสมาชิก: เอาค่าคุกกี้นี้ไปสวมเป็นตราสมาชิกไม่ได้
const secret = () => (process.env.NEXTAUTH_SECRET ? `planner-guest:v1:${process.env.NEXTAUTH_SECRET}` : '')
const nowSeconds = () => Math.floor(Date.now() / 1000)

function setCookie(res: NextApiResponse, value: string, maxAge: number): void {
  appendSetCookie(res, [`${cookieName()}=${value}`, 'Path=/', `Max-Age=${maxAge}`, 'HttpOnly', 'SameSite=Lax', ...(isSecureDeploy() ? ['Secure'] : [])].join('; '))
}

export function readGuest(req: NextApiRequest): string | null {
  return verifyMemberSeal(req.cookies?.[cookieName()], secret(), nowSeconds())?.u ?? null
}

async function ensureGuestRow(id: string, db: Db): Promise<void> {
  const now = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 19).replace('T', ' ')
  // createAt ว่าง: รายงาน "สมัครใหม่" อ่านวันจากช่องนี้ ผู้ซื้อที่ยังไม่สมัครต้องไม่ถูกนับ
  await db.insert(user).values({
    userId: id, name: 'ผู้ซื้อ Planner (ยังไม่ล็อกอิน)', accountName: GUEST_MARK, createAt: '', updateAt: now, loginAt: now,
    dob: '', time: '', isRememberTime: false, resultCode: '', placeName: '', usedPoint: 0, totalPoint: 0, isRefresh: false, shareImgProfileUrl: '',
  }).onConflictDoNothing()
}

/**
 * สมาชิกก่อนเสมอ (และรับคำสั่งซื้อที่ทำไว้ตอนยังไม่ล็อกอินเข้าบัญชีให้เลย) ไม่มีค่อยใช้ผู้ซื้อชั่วคราว.
 * create: ออกผู้ซื้อชั่วคราวใหม่ได้ (ขอราคา / บันทึกฟอร์ม) — จุดเก็บเงินและจุดอ่านไม่ออกให้.
 */
export async function resolveBuyer(req: NextApiRequest, res: NextApiResponse, opts: { create?: boolean } = {}, db: Db = defaultDb): Promise<ResolvedIdentity> {
  const who = await resolveSessionUserId(req, res)
  const guest = readGuest(req)
  if (who.ok) {
    if (memberCookieMismatch(req,who.userId)) return {ok:false,status:409,error:'identity mismatch'}
    if (guest) {
      await claimGuest(guest, who.userId, db)
      setCookie(res, '', 0)
    }
    return who
  }
  if (who.status === 409) return who // ตัวตนกำกวม: อย่ารับเงินในชื่อใครทั้งนั้น
  if (!opts.create) return guest ? { ok: true, userId: guest } : who
  if (!secret()) return who
  const id = guest ?? randomUUID()
  await ensureGuestRow(id, db)
  if (!guest) setCookie(res, signMemberSeal({ u: id, exp: nowSeconds() + TTL }, secret()), TTL)
  return { ok: true, userId: id }
}

/** ย้ายทุกอย่างของผู้ซื้อชั่วคราวเข้าบัญชีจริง. ทำซ้ำได้ · ไม่แตะแถวของสมาชิกจริงคนอื่น */
export async function claimGuest(guestId: string, memberId: string, db: Db = defaultDb): Promise<boolean> {
  if (guestId === memberId) return false
  return db.transaction(async (tx) => {
    const [g] = await tx.select({ id: user.userId }).from(user).where(and(eq(user.userId, guestId), eq(user.accountName, GUEST_MARK))).for('update')
    if (!g) return false
    await tx.update(plannerOrder).set({ userId: memberId }).where(eq(plannerOrder.userId, guestId))
    await tx.update(v2Payment).set({ userId: memberId }).where(eq(v2Payment.userId, guestId))
    await tx.update(paymentQuote).set({ userId: memberId }).where(eq(paymentQuote.userId, guestId))
    await tx.update(discountRedemption).set({ userId: memberId }).where(eq(discountRedemption.userId, guestId))
    return true
  })
}

export async function isGuest(userId: string, db: Db = defaultDb): Promise<boolean> {
  const r = await db.select({ one: sql`1` }).from(user).where(and(eq(user.userId, userId), eq(user.accountName, GUEST_MARK))).limit(1)
  return r.length > 0
}

/** Bearer link can claim ONE paid order, never the entire guest cookie account. */
export async function claimGuestOrder(orderId:string,guestId:string,memberId:string,db:Db=defaultDb):Promise<boolean>{
 return db.transaction(async tx=>{
  // Same lock order as cookie-wide claim: guest row first, then linked order/payment rows.
  const [g]=await tx.select({id:user.userId}).from(user).where(and(eq(user.userId,guestId),eq(user.accountName,GUEST_MARK))).for('update')
  if(!g)return false
  const [o]=await tx.select({id:plannerOrder.id,owner:plannerOrder.userId,ids:plannerOrder.paymentIds}).from(plannerOrder).where(eq(plannerOrder.id,orderId)).for('update')
  if(!o||o.owner!==guestId||!o.ids.length)return false
  const payments=await tx.select({id:v2Payment.id,owner:v2Payment.userId,quoteId:v2Payment.quoteId,status:v2Payment.status,failure:v2Payment.failureCode}).from(v2Payment).where(inArray(v2Payment.id,o.ids)).for('update')
  if(payments.length!==o.ids.length||payments.some(p=>p.owner!==guestId)||!payments.some(p=>p.status==='APPROVED'&&p.failure!=='gateway_reversed'))return false
  const quotes=payments.flatMap(p=>p.quoteId?[p.quoteId]:[])
  // Refuse ambiguous shared quote ownership; never transfer a quote used by a different order.
  if(quotes.length){
    const shared=await tx.select({id:v2Payment.id}).from(v2Payment).where(and(inArray(v2Payment.quoteId,quotes),notInArray(v2Payment.id,o.ids))).limit(1)
    if(shared.length)return false
    await tx.update(paymentQuote).set({userId:memberId}).where(and(eq(paymentQuote.userId,guestId),inArray(paymentQuote.id,quotes)))
  }
  await tx.update(plannerOrder).set({userId:memberId}).where(eq(plannerOrder.id,o.id))
  await tx.update(v2Payment).set({userId:memberId}).where(and(eq(v2Payment.userId,guestId),inArray(v2Payment.id,o.ids)))
  await tx.update(discountRedemption).set({userId:memberId}).where(and(eq(discountRedemption.userId,guestId),inArray(discountRedemption.paymentId,o.ids)))
  return true
 })
}
