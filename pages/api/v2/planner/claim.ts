// POST /api/v2/planner/claim { t } — สมาชิกที่ล็อกอินแล้วเก็บเล่มที่ซื้อไว้ตอนยังไม่ล็อกอินเข้าบัญชี.
// ถือลิงก์ = มีสิทธิ์เปิดเล่มอยู่แล้ว จึงใช้ได้แม้ล็อกอินจากเครื่องอื่น. เล่มที่มีเจ้าของแล้วย้ายไม่ได้.
import type { NextApiRequest, NextApiResponse } from 'next'
import { claimGuestOrder } from '@/lib/planner/buyer'
import { orderByToken } from '@/lib/planner/repo'
import { resolveSessionUserId } from '@/lib/v2/resolve-user'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const who = await resolveSessionUserId(req, res)
  if (!who.ok) return res.status(who.status).json({ error: who.error })
  const t = typeof req.body?.t === 'string' ? req.body.t : ''
  const found = /^[\w-]{32}$/.test(t) ? await orderByToken(t) : null
  if (!found?.paid) return res.status(404).json({ error: 'not found' })
  const ok = found.order.userId === who.userId || (await claimGuestOrder(found.order.id, found.order.userId, who.userId))
  return ok ? res.status(200).json({ ok }) : res.status(409).json({ error: 'already owned' })
}
