import type { NextApiRequest, NextApiResponse } from 'next'
import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { dashboardUsers } from '@/lib/db/schema'
import { isOpsAuthenticated, opsAdminUserId } from '@/lib/ops/gate'

// POST body avoids logging contact email or reference in URL. Exact search only, never exposes token.
type Row = { id: string; userId: string; reference: string; email: string; status: string; paid: boolean; amount: number; token?: string }
const rowsOf = <T,>(r: unknown): T[] => (Array.isArray(r) ? r : ((r as { rows?: T[] }).rows ?? [])) as T[]
const mask = (e: string) => e.replace(/^(.{1,2})[^@]*(@.*)$/, '$1•••$2')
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
  if (!isOpsAuthenticated(req)) return res.status(401).json({ error: 'Not authenticated' })
  const staff = opsAdminUserId(req)
  if (!staff || !/^[0-9a-f-]{36}$/i.test(staff)) return res.status(403).json({ error: 'staff login required' })
  const [admin] = await db.select({ active: dashboardUsers.isActive }).from(dashboardUsers).where(eq(dashboardUsers.id, staff)).limit(1)
  if (!admin?.active) return res.status(403).json({ error: 'staff inactive' })
  if (limited(staff)) return res.status(429).json({ error: 'try later' })
  const body = req.body ?? {}
  // Require explicit independent receipt verification by named staff; contact email alone is insufficient.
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
      VALUES (${randomUUID()},${staff},'planner:recover',${r.userId},${JSON.stringify({ reference: r.reference, evidence: body.evidence })}::jsonb,now())`)
  return res.status(200).json({ path: '/planner/o/' + r.token })
}
