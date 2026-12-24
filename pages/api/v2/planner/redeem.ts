// One-click paid Planner entitlement only. Generic coupon redemption stays unchanged.
import type { NextApiRequest, NextApiResponse } from 'next'
import { resolveSignedSessionUserId } from '@/lib/v2/resolve-user'
import { resolveSubscription } from '@/lib/v2/subscription'
import { orderByToken, ensureMemberCode } from '@/lib/planner/repo'
import { MEMBER_CODE_ENDS_AT, PLANNER_PACKS, isPlannerPack } from '@/lib/planner/config'
import { baziFetch } from '@/lib/bazi/fetch'
import { bkkToday } from '@/lib/planner/order-rules'
import { signMemberSeal, verifyMemberSeal } from '@/lib/auth/member-seal'
import { db } from '@/lib/db'
import { v2Payment, user } from '@/lib/db/schema'
import { and,eq,inArray } from 'drizzle-orm'
// One active one-click request per user in this single FE process. Engine caps each individual coupon.
// Does not serialize independent payment-settlement / generic redemption or other replicas.
const g=globalThis as typeof globalThis & { plannerRedeems?: Set<string> }
const active=g.plannerRedeems ??= new Set<string>()
const secret=(t:string)=>process.env.NEXTAUTH_SECRET ? 'planner-redeem:'+t+':'+process.env.NEXTAUTH_SECRET : ''

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (process.env.PLANNER_ONE_CLICK_ENABLED !== '1') return res.status(503).json({error:'use membership code'})
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const who = await resolveSignedSessionUserId(req, res)
  if (!who.ok) return res.status(who.status).json({error:'sign in required'})
  const t = typeof req.body?.t === 'string' ? req.body.t : ''
  if (!/^[\w-]{32}$/.test(t)) return res.status(404).json({ error: 'not found' })
  if (Date.now() > new Date(MEMBER_CODE_ENDS_AT).getTime()) return res.status(409).json({ reason: 'expired' })
  const found = await orderByToken(t)
  if (!found?.paid || !isPlannerPack(found.order.packageCode)) return res.status(404).json({ error: 'not found' })
  const now=Math.floor(Date.now()/1000)
  if(!secret(t)) return res.status(503).json({error:'unavailable'})
  if(req.body?.action==='preview') {
    const [member]=await db.select({name:user.name}).from(user).where(eq(user.userId,who.userId)).limit(1)
    const tier=await resolveSubscription(who.userId)
    const days=PLANNER_PACKS[found.order.packageCode].member.days
    return res.status(200).json({account:(member?.name?.slice(0,1)||'')+'••• ('+who.userId.slice(-6)+')', start:bkkToday(), days, eligible:tier.isPaid===false,
      challenge:signMemberSeal({u:who.userId,exp:now+300},secret(t))})
  }
  if(req.body?.confirm!==true||typeof req.body?.challenge!=='string'||verifyMemberSeal(req.body?.challenge,secret(t),now)?.u!==who.userId) return res.status(400).json({error:'confirmation required'})
  if(active.has(who.userId)) return res.status(409).json({reason:'busy'})
  active.add(who.userId)
  try {
    const code = await ensureMemberCode(found.order.id)
    const tier = await resolveSubscription(who.userId)
    if (tier.isPaid !== false) return res.status(409).json({ reason: tier.isPaid === true ? 'active' : 'unknown' })
    const pending=await db.select({id:v2Payment.id}).from(v2Payment).where(and(eq(v2Payment.userId,who.userId),eq(v2Payment.status,'PENDING'),inArray(v2Payment.tierCode,['PLUS','PRO']))).limit(1)
    if(pending.length) return res.status(409).json({reason:'unknown'})
    // Re-read after eligibility and issuance; refund would invalidate the coupon at the engine as well.
    if (!(await orderByToken(t))?.paid) return res.status(404).json({ error: 'not found' })
    const upstream = await baziFetch((process.env.BAZI_BASE_URL || 'http://localhost:3000') + '/api/coupon/redeem', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({anonId:who.userId,code}),
    })
    const result = await upstream.json().catch(()=>({}))
    return res.status(upstream.status).json({ ok: result.ok === true })
  } catch { return res.status(502).json({ error: 'redeem unavailable' }) } finally { active.delete(who.userId) }
}
