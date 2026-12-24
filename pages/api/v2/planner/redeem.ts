// One-click paid Planner entitlement only. Generic coupon redemption stays unchanged.
import type { NextApiRequest, NextApiResponse } from 'next'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { resolveSubscription } from '@/lib/v2/subscription'
import { orderByToken, ensureMemberCode } from '@/lib/planner/repo'
import { MEMBER_CODE_ENDS_AT } from '@/lib/planner/config'
import { baziFetch } from '@/lib/bazi/fetch'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  if (req.body?.confirm !== true) return res.status(400).json({ error: 'confirmation required' })
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  const t = typeof req.body?.t === 'string' ? req.body.t : ''
  if (!/^[\w-]{32}$/.test(t)) return res.status(404).json({ error: 'not found' })
  if (Date.now() > new Date(MEMBER_CODE_ENDS_AT).getTime()) return res.status(409).json({ reason: 'expired' })
  const found = await orderByToken(t)
  if (!found?.paid) return res.status(404).json({ error: 'not found' })
  try {
    const code = await ensureMemberCode(found.order.id)
    const tier = await resolveSubscription(who.userId)
    if (tier.isPaid !== false) return res.status(409).json({ reason: tier.isPaid === true ? 'active' : 'unknown' })
    // Re-read after eligibility and issuance; refund would invalidate the coupon at the engine as well.
    if (!(await orderByToken(t))?.paid) return res.status(404).json({ error: 'not found' })
    const upstream = await baziFetch((process.env.BAZI_BASE_URL || 'http://localhost:3000') + '/api/coupon/redeem', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({anonId:who.userId,code}),
    })
    const result = await upstream.json().catch(()=>({}))
    return res.status(upstream.status).json({ ok: result.ok === true })
  } catch { return res.status(502).json({ error: 'redeem unavailable' }) }
}
