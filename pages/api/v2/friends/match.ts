// GET /api/v2/friends/match — { matches: [{ friendId, percent, grade, elementTh }] } for the session member's own
// friend rows that have a love reading (CIEL mumate-home-v3-001 slice 16). Failure → 503; the list shows no percent.
import type { NextApiRequest, NextApiResponse } from 'next'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { listFriendMatches } from '@/lib/v2/friend-match'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'method not allowed' })
  }
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  try {
    res.setHeader('Cache-Control', 'private, no-store')
    return res.status(200).json({ matches: await listFriendMatches(who.userId) })
  } catch (e) {
    console.error('[v2][friends][match] failed:', e)
    return res.status(503).json({ error: 'unavailable' })
  }
}
