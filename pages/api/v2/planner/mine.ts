// GET /api/v2/planner/mine — เล่ม Planner ที่สมาชิกคนนี้จ่ายแล้ว สำหรับ "Planner ของฉัน" ในโปรไฟล์.
// ล็อกอินครั้งแรกหลังซื้อ = resolveBuyer ย้ายเล่มเข้าบัญชีให้ตรงนี้. ส่งแค่ที่การ์ดใช้ (ไม่มีวันเกิด อีเมล หรือโค้ดสมาชิก).
import type { NextApiRequest, NextApiResponse } from 'next'
import { paidOrdersOf } from '@/lib/planner/repo'
import { resolveBuyer } from '@/lib/planner/buyer'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  const who = await resolveBuyer(req, res)
  if (!who.ok) return res.status(who.status).json({ error: who.error })
  const books = await paidOrdersOf(who.userId)
  return res.status(200).json(req.query.summary === "1" ? { count: books.length } : { books })
}
