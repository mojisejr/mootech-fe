import type { NextApiRequest, NextApiResponse } from 'next'
import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { safeEqual } from '@/lib/security/constant-time'
import { OPS_COOKIE } from '@/lib/ops/gate'

// POST body avoids logging contact email or reference in URL. Exact search only, never exposes token.
type Row = { id: string; userId: string; reference: string; email: string; status: string; paid: boolean; amount: number; token?: string }
const rowsOf = <T,>(r: unknown): T[] => (Array.isArray(r) ? r : ((r as { rows?: T[] }).rows ?? [])) as T[]
const mask = (e: string) => { const at = e.lastIndexOf('@'); return at < 1 ? '•••' : '•••' + e.slice(at) }
const buckets = new Map<string, { count: number; until: number }>()
function limited(id: string) {
  const now = Date.now()
  const old = buckets.get(id)
  if (!old || old.until <= now) { buckets.set(id, { count: 1, until: now + 60_000 }); return false }
  return ++old.count > 20
}
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const key = process.env.OPS_DASHBOARD_KEY
  if (!key || !safeEqual(req.cookies?.[OPS_COOKIE], key)) return res.status(401).json({ error: 'Not authenticated' })
  // Owner-approved shared support identity. Dropdown ops_user is unsigned and is NOT an authorization or audit actor.
  const staff = 'shared-support'
  if (limited(staff)) return res.status(429).json({ error: 'try later' })
  const body = req.body ?? {}
  // Require explicit independent receipt verification by named staff; contact email alone is insufficient.
  if (body.action !== 'search' && body.action !== 'recover') return res.status(400).json({ error: 'invalid action' })
  const reveal = body.action === 'recover'
  if (reveal && (body.verified !== true || body.evidence !== 'payment_receipt_checked')) return res.status(400).json({ error: 'verify original payment receipt and ownership first' })
  const q = typeof body.query === 'string' ? body.query.trim() : ''
  if (!q || q.length > 254 || (reveal && !/^[a-zA-Z0-9_-]{3,100}$/.test(q))) return res.status(400).json({ error: 'invalid reference or email' })
  const selector = reveal || !q.includes('@') ? sql`p.order_id = ${q}` : sql`lower(o.delivery_email) = lower(${q})`
  const result = rowsOf<Row>(await db.execute(sql`SELECT DISTINCT ON (o.id) o.id, o.user_id AS "userId",
    p.order_id AS reference, o.delivery_email AS email, o.status, p.amount_satang AS amount,
    (p.status='APPROVED' AND p.failure_code IS DISTINCT FROM 'gateway_reversed') AS paid
    ${reveal ? sql`, o.token` : sql``}
    FROM planner_order o JOIN v2_payment p ON p.id = ANY(o.payment_ids)
    WHERE ${selector} ORDER BY o.id, (p.status='APPROVED' AND p.failure_code IS DISTINCT FROM 'gateway_reversed') DESC, p.created_at DESC LIMIT 20`))
  if (!reveal) return res.status(200).json({ orders: result.map(({ reference,email,status,amount,paid }) => ({ reference,email:mask(email),status,amount,paid })) })
  const r = result.length === 1 ? result[0] : undefined
  if (!r?.paid || !r.token) return res.status(404).json({ error: 'paid order not found' })
  // Audit must succeed BEFORE revealing the private capability. Never include token/contact/evidence image.
  await db.execute(sql`INSERT INTO ops_audit_log (id,admin_user_id,action,target_user_id,payload,created_at)
      VALUES (${randomUUID()},${null},'planner:recover',${r.userId},${JSON.stringify({ actor: 'authenticated shared support account', reference: r.reference, evidence: body.evidence })}::jsonb,now())`)
  return res.status(200).json({ path: '/planner/o/' + r.token })
}
