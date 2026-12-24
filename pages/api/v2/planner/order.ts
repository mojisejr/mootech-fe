// /api/v2/planner/order — คำสั่งซื้อ MU MY PLAN 2027 (ก่อนจ่าย). ตัวตนจาก session หรือผู้ซื้อชั่วคราว (lib/planner/buyer).
//   POST { form, orderId? } → { id }            สร้าง/แก้คำสั่งซื้อก่อนกดจ่าย
//   GET  ?charge= | ?order= → { token }          หน้า result หาลิงก์หน้ารับเล่มของเจ้าของ
//   GET  (ไม่มี query)      → { prefill }        เติมวันเกิดและอีเมลจากบัญชีให้ก่อน (แก้ได้)
import type { NextApiRequest, NextApiResponse } from 'next'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { user } from '@/lib/db/schema'
import { resolveBuyer } from '@/lib/planner/buyer'
import { bkkToday, validateForm } from '@/lib/planner/order-rules'
import { saveOrder, tokenForPayment } from '@/lib/planner/repo'

const q = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy','no-referrer')
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const who = await resolveBuyer(req, res, { create: req.method === 'POST' })
  if (!who.ok) return req.method === 'GET' && req.query.redirect === '1' ? res.redirect(302,'/planner/my') : res.status(who.status).json({ error: who.error })

  if (req.method === 'GET') {
    const ref = { charge: q(req.query.charge), order: q(req.query.order) }
    if (ref.charge || ref.order) {
      const token = await tokenForPayment(who.userId, ref)
      if(req.query.redirect === '1') return res.redirect(302,token ? '/planner/o/'+token : '/planner/my')
      return token ? res.status(200).json({ token }) : res.status(404).json({ error: 'not found' })
    }
    const [u] = await db.select({ email: user.email, dob: user.dob, time: user.time, known: user.isRememberTime, gender: user.gender }).from(user).where(eq(user.userId, who.userId)).limit(1)
    const g = (u?.gender ?? '').toLowerCase()
    return res.status(200).json({
      prefill: {
        deliveryEmail: u?.email ?? '',
        birthDate: /^\d{4}-\d{2}-\d{2}/.exec(u?.dob ?? '')?.[0] ?? '',
        birthTime: u?.known ? (/^\d{2}:\d{2}/.exec(u?.time ?? '')?.[0] ?? '') : '',
        sexAtBirth: g === 'male' || g === 'female' ? g : '',
      },
    })
  }

  const body = (req.body ?? {}) as Record<string, unknown>
  const v = validateForm(body, bkkToday())
  if (!v.ok) return res.status(400).json({ error: 'incomplete', missing: v.missing })
  const existing = typeof body.orderId === 'string' && UUID.test(body.orderId) ? body.orderId : null
  const saved = await saveOrder(who.userId, v.value, existing)
  return res.status(200).json({ id: saved.id })
}
