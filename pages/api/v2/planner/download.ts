// GET /api/v2/planner/download?t=<token> — ปุ่มดาวน์โหลด (หน้าเว็บและในอีเมล) → ลิงก์โหลดอายุสั้นจาก storage.
import type { NextApiRequest, NextApiResponse } from 'next'
import { orderByToken } from '@/lib/planner/repo'
import { signDownload } from '@/lib/planner/storage'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  const t = typeof req.query.t === 'string' ? req.query.t : ''
  const found = /^[\w-]{32}$/.test(t) ? await orderByToken(t) : null
  if (!found || !found.paid) return res.status(404).send('ไม่พบคำสั่งซื้อนี้')
  // ยังไม่เสร็จ → หน้ารับเล่มบอกความคืบหน้าได้ดีกว่าข้อความ error
  if (found.order.status !== 'READY' || !found.order.pdfKey) return res.redirect(302, `/planner/o/${t}`)
  return res.redirect(302, await signDownload(found.order.pdfKey, `MU MY PLAN 2027 ${found.order.coverName}.pdf`))
}
