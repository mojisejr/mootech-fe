// GET /api/v2/notifications — the notification centre's items and the last อ่านทั้งหมด (CIEL mumate-home-v3-001 slice 18).
import type { NextApiRequest, NextApiResponse } from 'next'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { listCentre } from '@/lib/v2/notification-centre'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'method not allowed' })
  }
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  try {
    res.setHeader('Cache-Control', 'private, no-store')
    return res.status(200).json(await listCentre(who.userId))
  } catch (e) {
    console.error('[v2][notifications] failed:', e)
    return res.status(503).json({ error: 'unavailable' })
  }
}
