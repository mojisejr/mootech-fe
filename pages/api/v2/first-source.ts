// POST /api/v2/first-source — a landing page tells the server which link or site brought this visitor. The first answer
// wins and stays in an httpOnly cookie for 30 days, read once when they accept the policy in first run (lib/crm/member-trace). Closed
// (MEMBER_TRACE_OPEN) or analytics switched off = no cookie. Always 204: the page has nothing to do with the answer.
import type { NextApiRequest, NextApiResponse } from 'next'
import { analyticsAllowed } from '@/lib/analytics/consent'
import { isSecureDeploy } from '@/lib/auth/liff-carry'
import { encodeFirstSource, firstSourceOf, FIRST_SOURCE_COOKIE, FIRST_SOURCE_DAYS } from '@/lib/crm/first-source'
import { releaseAudience } from '@/lib/release/parts'

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } }

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  res.setHeader('Cache-Control', 'no-store')
  const open = releaseAudience('memberTrace') === 'everyone' && analyticsAllowed(req.headers.cookie ?? '')
  const s = open && !req.cookies[FIRST_SOURCE_COOKIE] && req.body && typeof req.body === 'object' ? firstSourceOf(req.body) : null
  if (s) {
    res.setHeader('Set-Cookie', [
      `${FIRST_SOURCE_COOKIE}=${encodeFirstSource(s)}`, 'Path=/', `Max-Age=${FIRST_SOURCE_DAYS * 86400}`, 'HttpOnly', 'SameSite=Lax', ...(isSecureDeploy() ? ['Secure'] : []),
    ].join('; '))
  }
  return res.status(204).end()
}
