// lib/v2/notification-centre.ts — what the notification centre lists (CIEL mumate-home-v3-001 slice 18).
// Figma noti-01 (55726:3541), built from what the app already records for the member, nothing invented:
//   ปฏิทิน  member_notification — each good-day / caution-day push sent (slice 17)
//   เพื่อน   a friend in the app ran a love reading on the member and the member has not looked back (04/06's data)
//            a member who signed up with this member's invite code (the in-app friend link of slice 11)
// Friend requests with ยอมรับ / ไม่รับ are not here: they wait on the team's PDPA decision (noti-02).
// Unread = newer than the member's last อ่านทั้งหมด (notification_read). Names are first names; no id or birth leaves.
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { listRanWithMe } from '@/lib/v2/friend-link'
import { blockedSql } from '@/lib/v2/friend-privacy'
import { lookBackHref } from '@/features/v2-friends/in-app'

const rowsOf = (r: unknown): Array<Record<string, unknown>> =>
  Array.isArray(r) ? (r as Array<Record<string, unknown>>) : ((r as { rows?: Array<Record<string, unknown>> })?.rows ?? [])
const str = (v: unknown) => (typeof v === 'string' ? v : v instanceof Date ? v.toISOString() : '')
const first = (name: string) => name.trim().split(/\s+/)[0] || ''

export type CentreItem = {
  id: string
  group: 'friend' | 'calendar'
  kind: 'good_day' | 'caution_day' | 'friend_ran' | 'friend_joined'
  title: string
  body: string
  url: string
  at: string
  pictureUrl?: string
  name?: string
}

/** ISO of a timestamp column ('YYYY-MM-DD HH:mm:ss' Bangkok from legacy rows, or a Date/ISO). */
export function isoOf(v: unknown): string {
  const s = str(v)
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) return new Date(`${s.replace(' ', 'T')}+07:00`).toISOString()
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

export async function listCentre(userId: string): Promise<{ items: CentreItem[]; readAt: string | null }> {
  const [cal, ran, joined, read] = await Promise.all([
    db.execute(sql`
      SELECT id, kind, title, body, url, created_at FROM member_notification
       WHERE user_id = ${userId} AND created_at > now() - interval '30 days'
       ORDER BY created_at DESC LIMIT 50`).then(rowsOf),
    listRanWithMe(userId),
    db.execute(sql`
      SELECT r.id::text AS id, u.name, u.picture_url, r.created_at FROM bazi_referral_redemption r
        JOIN "user" u ON u.user_id = r.referee_anon_id
       WHERE r.referrer_anon_id = ${userId} AND r.created_at > now() - interval '30 days'
         AND NOT ${blockedSql(userId, sql`r.referee_anon_id`)} -- a member either side blocked is not listed (owner, 2026-12-03)
       ORDER BY r.created_at DESC LIMIT 20`).then(rowsOf),
    db.execute(sql`SELECT read_at FROM notification_read WHERE user_id = ${userId} LIMIT 1`).then(rowsOf),
  ])
  const items: CentreItem[] = []
  for (const r of cal) {
    const kind = r.kind === 'caution_day' ? 'caution_day' : 'good_day'
    items.push({ id: `n-${str(r.id)}`, group: 'calendar', kind, title: str(r.title), body: str(r.body), url: str(r.url) || '/v2/calendar', at: isoOf(r.created_at) })
  }
  for (const r of ran) {
    const who = first(r.name)
    if (!who) continue
    items.push({
      id: `ran-${r.pairId}`, group: 'friend', kind: 'friend_ran', name: who, pictureUrl: r.pictureUrl,
      title: `คุณ${who}ดูดวงคู่กับคุณ`,
      body: typeof r.percent === 'number' ? `ความเข้ากัน ${Math.round(r.percent)}% แตะเพื่อดูกลับ` : 'แตะเพื่อดูกลับ',
      url: lookBackHref(r.pairId), at: isoOf(r.at),
    })
  }
  for (const r of joined) {
    const who = first(str(r.name))
    if (!who) continue
    items.push({
      id: `join-${str(r.id)}`, group: 'friend', kind: 'friend_joined', name: who, pictureUrl: str(r.picture_url),
      title: `คุณ${who}เป็นเพื่อนกับคุณแล้ว`, body: 'สมัครด้วยโค้ดของคุณ', url: '/v2/friends', at: isoOf(r.created_at),
    })
  }
  items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  const readAt = read[0] ? isoOf(read[0].read_at) || null : null
  return { items: items.filter((i) => i.at), readAt }
}

export async function markAllRead(userId: string): Promise<void> {
  await db.execute(sql`
    INSERT INTO notification_read (user_id, read_at) VALUES (${userId}, now())
    ON CONFLICT (user_id) DO UPDATE SET read_at = now()`)
}
