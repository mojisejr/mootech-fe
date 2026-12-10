// /api/v2/friends/requests — friend requests and what a friend sees (CIEL mumate-home-v3-001 slice 33). lib/v2/friend-share.
//   POST { pairId, action: 'accept', share }   → { ok, state }   accept, with what they may see
//   POST { pairId, action: 'decline' }         → { ok, state }   the other side is not told
//   POST { friendId, action: 'share', share }  → { ok }          change it later, for a friend in my list
//   GET  ?friendId=                            → { share }       what that friend sees now
// Closed (404) unless the part is open for the session's member. No member's user_id ever leaves the server.
import type { NextApiRequest, NextApiResponse } from 'next'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { linkInAppFriend } from '@/lib/v2/friend-link'
import { memberOfRow } from '@/lib/v2/friend-privacy'
import { answerRequest, requestsOpen, setShare, SHARE_ALL, shareOf } from '@/lib/v2/friend-share'
import { parseShare } from '@/features/v2-friends/share'

const ID = /^[0-9a-f-]{36}$/i
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  if (!requestsOpen(who.userId)) return res.status(404).json({ error: 'not found' })
  res.setHeader('Cache-Control', 'private, no-store')

  try {
    if (req.method === 'GET') {
      const member = await memberOfRow(who.userId, text(req.query.friendId))
      if (!member) return res.status(404).json({ error: 'friend not found' })
      return res.status(200).json({ share: await shareOf(who.userId, member) })
    }

    const b = (req.body ?? {}) as Record<string, unknown>
    const action = text(b.action)
    const share = parseShare(b.share)
    if (action === 'share') {
      if (!share) return res.status(400).json({ error: 'share is required' })
      const member = await memberOfRow(who.userId, text(b.friendId))
      if (!member) return res.status(404).json({ error: 'friend not found' })
      await setShare(who.userId, member, share)
      return res.status(200).json({ ok: true })
    }
    if (action !== 'accept' && action !== 'decline') return res.status(400).json({ error: 'action is required' })
    const pairId = text(b.pairId)
    if (!ID.test(pairId)) return res.status(400).json({ error: 'pairId is required' })
    if (action === 'accept' && !share) return res.status(400).json({ error: 'share is required' }) // never accept without the choice

    const out = await answerRequest(who.userId, pairId, action === 'accept', share ?? SHARE_ALL)
    if (!out.ok) return res.status(out.reason === 'not-found' ? 404 : 409).json({ ok: false, reason: out.reason })
    // Both have accepted: each belongs in the other's list, where what is shared can be changed. Best effort — a full
    // list must not undo the answer. One after the other: the database pool may be a single connection.
    if (out.state === 'friends') {
      for (const id of [who.userId, out.memberId]) await linkInAppFriend(id, pairId).catch(() => undefined)
    }
    return res.status(200).json({ ok: true, state: out.state })
  } catch (e) {
    console.error('[v2][friends][requests] failed:', e instanceof Error ? e.name : 'unknown')
    return res.status(503).json({ error: 'unavailable' })
  }
}
