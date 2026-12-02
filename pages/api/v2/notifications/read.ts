// POST /api/v2/notifications/read — อ่านทั้งหมด: everything up to now reads as read (CIEL mumate-home-v3-001 slice 18).
import type { NextApiRequest, NextApiResponse } from 'next'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { markAllRead } from '@/lib/v2/notification-centre'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'method not allowed' })
  }
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  try {
    await markAllRead(who.userId)
    return res.status(200).json({ ok: true })
  } catch (e) {
    console.error('[v2][notifications][read] failed:', e)
    return res.status(503).json({ error: 'unavailable' })
  }
}
