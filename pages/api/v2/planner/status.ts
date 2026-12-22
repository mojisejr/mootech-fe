// GET /api/v2/planner/status?t=<token> — สถานะเล่มสำหรับหน้ารับ Planner. token ในลิงก์คือกุญแจ (เปิดจากอีเมลได้โดยไม่ล็อกอิน)
// จึงไม่ส่งวันเกิดกลับ และปิดบังอีเมล.
import type { NextApiRequest, NextApiResponse } from 'next'
import { isGuest } from '@/lib/planner/buyer'
import { orderByToken, ensureMemberCode } from '@/lib/planner/repo'

const mask = (e: string) => e.replace(/^(.{1,2})[^@]*(@.*)$/, '$1•••$2')

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  const t = typeof req.query.t === 'string' ? req.query.t : ''
  const found = /^[\w-]{32}$/.test(t) ? await orderByToken(t) : null
  if (!found) return res.status(404).json({ error: 'not found' })
  const { order: o, payment } = found
  if (!payment) return res.status(200).json({ paid: false, packageCode: o.packageCode })
  return res.status(200).json({
    paid: true,
    guest: await isGuest(o.userId),
    status: o.status,
    progress: o.progress,
    packageCode: o.packageCode,
    theme: o.theme,
    coverName: o.coverName,
    email: mask(o.deliveryEmail),
    emailed: o.emailedAt !== null,
    memberCode: await ensureMemberCode(o.id),
    receipt: { orderId: payment.orderId, amountSatang: payment.amountSatang, method: payment.method, paidAt: payment.createdAt.toISOString() },
  })
}
