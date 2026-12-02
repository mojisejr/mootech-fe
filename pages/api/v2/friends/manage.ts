// POST /api/v2/friends/manage — the friends manage sheet (CIEL mumate-home-v3-001 slice 19; Figma 55726:2269).
//   { friendId, action: 'hide' | 'unhide' | 'block' | 'report', reason? }
// friendId is MY member_with_friend row; it must be a friend in the app (a member), never a typed profile.
// hide/unhide: my reading is hidden from / shown to that friend · block: neither side finds or reads the other ·
// report: stored for the team, the other side is not told. ลบ stays on DELETE /api/member-with-friend.
import type { NextApiRequest, NextApiResponse } from 'next'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { block, memberOfRow, report, setHidden } from '@/lib/v2/friend-privacy'

const ACTIONS = new Set(['hide', 'unhide', 'block', 'report'])

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'method not allowed' })
  }
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  const b = (req.body ?? {}) as { friendId?: unknown; action?: unknown; reason?: unknown }
  const friendId = typeof b.friendId === 'string' ? b.friendId : ''
  const action = typeof b.action === 'string' ? b.action : ''
  if (!friendId || !ACTIONS.has(action)) return res.status(400).json({ error: 'friendId and action are required' })
  try {
    const memberId = await memberOfRow(who.userId, friendId)
    if (!memberId) return res.status(404).json({ error: 'not a friend in the app' })
    if (action === 'hide' || action === 'unhide') await setHidden(who.userId, memberId, action === 'hide')
    else if (action === 'block') await block(who.userId, memberId)
    else await report(who.userId, memberId, typeof b.reason === 'string' ? b.reason : '')
    return res.status(200).json({ ok: true, action })
  } catch (e) {
    console.error('[v2][friends][manage] failed:', e)
    return res.status(503).json({ error: 'unavailable' })
  }
}
