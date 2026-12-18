// POST /api/v2/planner/email { t } — กด "ส่งเข้าอีเมลอีกครั้ง". ส่งไปอีเมลในคำสั่งซื้อเท่านั้น (เปลี่ยนปลายทางจากตรงนี้ไม่ได้).
import type { NextApiRequest, NextApiResponse } from 'next'
import { orderByToken } from '@/lib/planner/repo'
import { deliverEmail } from '@/lib/planner/deliver'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const t = typeof req.body?.t === 'string' ? req.body.t : ''
  const found = /^[\w-]{32}$/.test(t) ? await orderByToken(t) : null
  if (!found || !found.paid) return res.status(404).json({ error: 'not found' })
  const r = await deliverEmail(found.order)
  return res.status(r === 'SENT' ? 200 : r === 'WAIT' ? 429 : 502).json({ result: r })
}
