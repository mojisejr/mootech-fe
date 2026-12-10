// Cron — the good-day (20:00) and caution-day (07:00) pushes (CIEL mumate-home-v3-001 slice 17; Figma noti-06).
// GET /api/cron/calendar-days?kind=good_day|caution_day, called by the host scheduler at that Bangkok hour.
//   good_day     tomorrow is golden (A+ A A−) → "พรุ่งนี้เป็นวันดีของคุณ N%"   default ON
//   caution_day  today is an avoid day        → "วันนี้เป็นวันที่ควรระวัง N%"  default OFF
//                The lock screen shows only a teaser, and a member whose morning push already says it today gets
//                no caution push (owner, 2026-12-03); the centre keeps the full words.
// Who: members with a push subscription whose switch is on (no calendar_push row = Figma's default). Claim first
// (mark *_sent_date = today, at-most-once per day like daily-fortune), then send outside the statement. Each push
// sent is also written to member_notification for the notification centre (slice 18).
// DAILY_FORTUNE_TEST_ONLY_USER_IDS (staging only) limits every claim to those members, and with it `?any_time=1`
// runs outside the hour; unset, both are ignored. secret gate = the whole security boundary.
import type { NextApiRequest, NextApiResponse } from 'next'
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { createDbRepo } from '@/lib/push/repo'
import { sendPush } from '@/lib/push/send'
import { isAuthorized } from '@/lib/push/authorize'
import { bkkDateOf } from '@/lib/v2/daily-fortune-access'
import { pushOnly, testOnlyUserIds } from './daily-fortune'
import {
  CALENDAR_PUSH_TIME, addDaysIso, cautionDayNotice, cautionDayTeaser, goodDayNotice, morningPushCoversCaution, readMemberDay,
  recordNotification, type CalendarPushKind,
} from '@/lib/push/calendar-days'
import { withPushUtm } from '@/lib/push/payload'

const isKind = (v: unknown): v is CalendarPushKind => v === 'good_day' || v === 'caution_day'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method not allowed' })
  if (!isAuthorized(req.headers.authorization, process.env.CRON_SECRET)) return res.status(401).json({ ok: false, error: 'unauthorized' })
  const kind = req.query.kind
  if (!isKind(kind)) return res.status(400).json({ ok: false, error: 'kind must be good_day or caution_day' })

  const now = new Date()
  const today = bkkDateOf(now)
  const hour = new Date(now.getTime() + 7 * 3600e3).getUTCHours()
  const only = pushOnly('calendarPush')
  if (only !== null && only.length === 0) return res.status(200).json({ ok: true, skipped: 'not open' })
  const anyTime = testOnlyUserIds() !== null && req.query.any_time === '1'
  if (!anyTime && hour !== CALENDAR_PUSH_TIME[kind].hour) return res.status(200).json({ ok: true, skipped: 'not this hour', hour })

  const onlyClause = only ? sql`AND ps.user_id IN (${sql.join(only.map((id) => sql`${id}`), sql`, `)})` : sql``
  const claimed = (kind === 'good_day'
    ? await db.execute(sql`
      INSERT INTO calendar_push (user_id, good_sent_date)
      SELECT DISTINCT ps.user_id, ${today} FROM push_subscription ps
        LEFT JOIN calendar_push cp ON cp.user_id = ps.user_id
       WHERE COALESCE(cp.good_day, true) AND (cp.good_sent_date IS NULL OR cp.good_sent_date <> ${today}) ${onlyClause}
      ON CONFLICT (user_id) DO UPDATE SET good_sent_date = EXCLUDED.good_sent_date
       WHERE calendar_push.good_sent_date IS DISTINCT FROM EXCLUDED.good_sent_date
      RETURNING user_id AS "userId"`)
    : await db.execute(sql`
      INSERT INTO calendar_push (user_id, caution_sent_date)
      SELECT DISTINCT ps.user_id, ${today} FROM push_subscription ps
        LEFT JOIN calendar_push cp ON cp.user_id = ps.user_id
       WHERE COALESCE(cp.caution_day, false) AND (cp.caution_sent_date IS NULL OR cp.caution_sent_date <> ${today}) ${onlyClause}
      ON CONFLICT (user_id) DO UPDATE SET caution_sent_date = EXCLUDED.caution_sent_date
       WHERE calendar_push.caution_sent_date IS DISTINCT FROM EXCLUDED.caution_sent_date
      RETURNING user_id AS "userId"`)) as unknown as Array<{ userId: string }>

  const rows = Array.isArray(claimed) ? claimed : ((claimed as { rows?: Array<{ userId: string }> }).rows ?? [])
  const repo = createDbRepo(db)
  const day = kind === 'good_day' ? addDaysIso(today, 1) : today
  let sent = 0, notThatDay = 0, unknown = 0, noDevice = 0, failed = 0, deletedSubscriptions = 0, coveredByMorning = 0
  for (const row of rows) {
    try {
      const read = await readMemberDay(row.userId, day)
      if (!read) { unknown += 1; continue }
      const notice = kind === 'good_day' ? goodDayNotice(read, day) : cautionDayNotice(read, day)
      if (!notice) { notThatDay += 1; continue }
      if (kind === 'caution_day' && await morningPushCoversCaution(row.userId, now)) { coveredByMorning += 1; continue }
      const subs = await repo.loadSubscriptions(row.userId)
      if (subs.length === 0) { noDevice += 1; continue }
      // slice 28 (GA): only the push's link carries utm; the notification centre keeps the plain link (recordNotification below)
      const shown = kind === 'caution_day' ? cautionDayTeaser(notice) : notice
      const payload = { ...shown, url: withPushUtm(shown.url, kind) }
      let delivered = false
      for (const sub of subs) {
        const outcome = await sendPush(sub, payload)
        if (outcome.status === 'ok') delivered = true
        else if (outcome.status === 'gone') { await repo.deleteSubscription(sub.id); deletedSubscriptions += 1 }
      }
      if (delivered) { sent += 1; await recordNotification(row.userId, kind, notice) }
    } catch {
      failed += 1
    }
  }
  return res.status(200).json({ ok: true, kind, day, claimed: rows.length, sent, notThatDay, coveredByMorning, unknown, noDevice, failed, deletedSubscriptions, testOnly: only ? only.length : 0 })
}
