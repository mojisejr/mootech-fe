// Cron — the notice before a member's package ends (bug report 2; lib/push/plan-expiry).
// GET /api/cron/plan-expiry, called by the host scheduler at 10:00 Bangkok. Closed on production until
// PLAN_EXPIRY_NOTICE_OPEN is set (lib/release/parts); on staging DAILY_FORTUNE_TEST_ONLY_USER_IDS limits it to those
// members, and with it `?any_time=1` runs outside the hour. secret gate = the whole security boundary.
// Each notice is written to the notification centre first (that is the claim), then pushed to the member's devices.
import type { NextApiRequest, NextApiResponse } from 'next'
import { db } from '@/lib/db'
import { createDbRepo } from '@/lib/push/repo'
import { sendPush } from '@/lib/push/send'
import { isAuthorized } from '@/lib/push/authorize'
import { withPushUtm } from '@/lib/push/payload'
import { PLAN_EXPIRY_HOUR, claimExpiryNotice, expiryNotice, listExpiring } from '@/lib/push/plan-expiry'
import { pushOnly, testOnlyUserIds } from './daily-fortune'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' })
  if (!isAuthorized(req.headers.authorization, process.env.CRON_SECRET)) return res.status(401).json({ ok: false, error: 'unauthorized' })

  const now = new Date()
  const only = pushOnly('planExpiryNotice')
  if (only !== null && only.length === 0) return res.status(200).json({ ok: true, skipped: 'not open' })
  const hour = new Date(now.getTime() + 7 * 3600e3).getUTCHours()
  const anyTime = testOnlyUserIds() !== null && req.query.any_time === '1'
  if (!anyTime && hour !== PLAN_EXPIRY_HOUR) return res.status(200).json({ ok: true, skipped: 'not this hour', hour })

  const repo = createDbRepo(db)
  const due = await listExpiring(now, only)
  let sent = 0, already = 0, pushed = 0, failed = 0, deletedSubscriptions = 0
  for (const { userId, due: d } of due) {
    try {
      const notice = expiryNotice(d)
      if (!(await claimExpiryNotice(userId, d, notice))) { already += 1; continue }
      sent += 1
      const payload = { ...notice, url: withPushUtm(notice.url, 'plan_expiry') }
      let delivered = false
      for (const sub of await repo.loadSubscriptions(userId)) {
        const outcome = await sendPush(sub, payload)
        if (outcome.status === 'ok') delivered = true
        else if (outcome.status === 'gone') { await repo.deleteSubscription(sub.id); deletedSubscriptions += 1 }
      }
      if (delivered) pushed += 1
    } catch {
      failed += 1
    }
  }
  return res.status(200).json({ ok: true, due: due.length, sent, pushed, already, failed, deletedSubscriptions, testOnly: only ? only.length : 0 })
}
