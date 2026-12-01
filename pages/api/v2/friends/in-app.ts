// /api/v2/friends/in-app — friends in the app (CIEL mumate-home-v3-001 slice 11, FOMO set 4). lib/v2/friend-link.
//   GET            → { friends: [{ pairId, name, pictureUrl, linked }], ranWithMe: [{ pairId, name, pictureUrl, percent, grade }] }
//                    friends   = the other side of my invite-code pairs (06's picker list)
//                    ranWithMe = partners who ran ดูดวงคู่รัก on me that I have not run back (04, 06)
//   POST {pairId}   → { ok, friend: { id, name, surname, picture_url } } — my row that links to them (made on first pick)
// The caller is the SESSION's user, and no member's user_id leaves the server; a pairId outside their own pairs is 404, the same answer as one that does not exist.
import type { NextApiRequest, NextApiResponse } from 'next'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { linkInAppFriend, listInAppFriends, listRanWithMe } from '@/lib/v2/friend-link'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)

  try {
    if (req.method === 'GET') {
      const [friends, ranWithMe] = await Promise.all([listInAppFriends(who.userId), listRanWithMe(who.userId)])
      res.setHeader('Cache-Control', 'private, no-store')
      return res.status(200).json({
        friends: friends.map((f) => ({ pairId: f.pairId, name: f.name, pictureUrl: f.pictureUrl, linked: f.friendRowId !== null })),
        ranWithMe: ranWithMe.map(({ pairId, name, pictureUrl, percent, grade }) => ({ pairId, name, pictureUrl, percent, grade })),
      })
    }

    const pairId = typeof req.body?.pairId === 'string' ? req.body.pairId.trim() : ''
    if (!/^[0-9a-f-]{36}$/i.test(pairId)) return res.status(400).json({ error: 'pairId is required' })
    const out = await linkInAppFriend(who.userId, pairId)
    if (out.ok) return res.status(200).json({ ok: true, friend: out.friend })
    if (out.reason === 'quota') return res.status(410).json(out.body)
    if (out.reason === 'no-birth') return res.status(422).json({ ok: false, reason: 'no-birth', error: 'เพื่อนยังไม่ได้ใส่วันเกิด' })
    return res.status(404).json({ ok: false, reason: 'not-a-friend', error: 'friend not found' })
  } catch {
    return res.status(503).json({ error: 'friends unavailable' })
  }
}
