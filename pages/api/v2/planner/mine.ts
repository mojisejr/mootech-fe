// GET /api/v2/planner/mine — เล่ม Planner ที่สมาชิกคนนี้จ่ายแล้ว สำหรับ "Planner ของฉัน" ในโปรไฟล์.
// ตัวตนจาก session เท่านั้น. ส่งแค่ที่การ์ดใช้ (ไม่มีวันเกิด อีเมล หรือโค้ดสมาชิก).
import type { NextApiRequest, NextApiResponse } from 'next'
import { paidOrdersOf } from '@/lib/planner/repo'
import { resolveSessionUserId } from '@/lib/v2/resolve-user'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  const who = await resolveSessionUserId(req, res)
  if (!who.ok) return res.status(who.status).json({ error: who.error })
  return res.status(200).json({ books: await paidOrdersOf(who.userId) })
}
