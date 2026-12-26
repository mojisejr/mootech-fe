// lib/v2/notification-centre.ts — what the notification centre lists (CIEL mumate-home-v3-001 slice 18).
// Figma noti-01 (55726:3541), built from what the app already records for the member, nothing invented:
//   ปฏิทิน  member_notification — each good-day / caution-day push sent (slice 17)
//   บัญชี   member_notification — the notice before a package ends (lib/push/plan-expiry); listed under ทั้งหมด only
//   เพื่อน   a friend in the app ran a love reading on the member and the member has not looked back (04/06's data)
//            a member who signed up with this member's invite code (the in-app friend link of slice 11)
//            a friend request and its answer, while that part is open (slice 33; lib/v2/friend-share)
// Unread = newer than the member's last อ่านทั้งหมด (notification_read). Names are first names; no id or birth leaves.
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { listRanWithMe } from '@/lib/v2/friend-link'
import { blockedSql } from '@/lib/v2/friend-privacy'
import { listPairs, requestsOpen, type FriendPair } from '@/lib/v2/friend-share'
import { lookBackHref } from '@/features/v2-friends/in-app'
import { shareLine, type FriendShare } from '@/features/v2-friends/share'
import type { RequestKind } from '@/features/v2-notifications/centre'

const rowsOf = (r: unknown): Array<Record<string, unknown>> =>
  Array.isArray(r) ? (r as Array<Record<string, unknown>>) : ((r as { rows?: Array<Record<string, unknown>> })?.rows ?? [])
const str = (v: unknown) => (typeof v === 'string' ? v : v instanceof Date ? v.toISOString() : '')
const first = (name: string) => name.trim().split(/\s+/)[0] || ''

export type CentreItem = {
  id: string
  group: 'friend' | 'calendar' | 'account'
  kind: 'good_day' | 'caution_day' | 'plan_expiry' | 'friend_ran' | 'friend_joined' | RequestKind
  title: string
  body: string
  url: string
  at: string
  pictureUrl?: string
  name?: string
  pairId?: string
  source?: string
  /** what I chose to share, while I wait for their answer */
  share?: FriendShare
}

/** ISO of a timestamp column ('YYYY-MM-DD HH:mm:ss' Bangkok from legacy rows, or a Date/ISO). */
export function isoOf(v: unknown): string {
  const s = str(v)
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) return new Date(`${s.replace(' ', 'T')}+07:00`).toISOString()
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

const DAYS_30 = 30 * 86400e3
const KIND: Record<Exclude<FriendPair['state'], 'linked'>, RequestKind> = { pending: 'friend_request', friends: 'friend_accepted', waiting: 'friend_waiting', declined: 'friend_declined' }

/** The centre's rows for the member's invite pairs. An unanswered request stays however old; an answer stays 30 days. */
export function requestItems(pairs: readonly FriendPair[], now: Date): CentreItem[] {
  const out: CentreItem[] = []
  for (const p of pairs) {
    const who = first(p.name)
    if (!who) continue
    const at = p.state === 'pending' || p.state === 'linked' ? isoOf(p.joinedAt) : isoOf(p.decidedAt)
    if (p.state !== 'pending' && now.getTime() - new Date(at).getTime() > DAYS_30) continue
    const base = { group: 'friend' as const, name: who, pictureUrl: p.pictureUrl, at }
    if (p.state === 'linked') { // friends since before requests: the row they already had, for whoever invited
      if (p.invitedByMe) out.push({ ...base, id: `join-${p.pairId}`, kind: 'friend_joined', title: `คุณ${who}เป็นเพื่อนกับคุณแล้ว`, body: 'สมัครด้วยโค้ดของคุณ', url: '/v2/friends' })
      continue
    }
    const source = p.invitedByMe ? 'สมัครสมาชิกด้วยโค้ดชวนเพื่อนของคุณ' : 'คุณสมัครสมาชิกด้วยโค้ดของเขา'
    const words = {
      pending: p.invitedByMe
        ? { title: `คุณ${who}ขอเป็นเพื่อนกับคุณ`, body: 'สมัครด้วยโค้ดของคุณ' }
        : { title: `คุณ${who}ชวนคุณเป็นเพื่อน`, body: 'คุณสมัครด้วยโค้ดของเขา' },
      friends: { title: `เป็นเพื่อนกับคุณ${who}แล้ว`, body: shareLine(p.share) },
      waiting: { title: `ตอบรับคุณ${who}แล้ว`, body: 'จะเป็นเพื่อนกันเมื่อเขาตอบรับ' },
      declined: { title: `ไม่รับคำขอจากคุณ${who}แล้ว`, body: 'เขาจะไม่รู้ว่าคุณกดไม่รับ' },
    }[p.state]
    out.push({ ...base, ...words, id: `req-${p.pairId}`, kind: KIND[p.state], pairId: p.pairId, source, url: '', ...(p.state === 'waiting' ? { share: p.share } : null) })
  }
  return out
}

export async function listCentre(userId: string): Promise<{ items: CentreItem[]; readAt: string | null }> {
  const asking = requestsOpen(userId) // slice 33: while open, a sign-up is a request, not yet a friend
  const [cal, ran, joined, read, pairs] = await Promise.all([
    db.execute(sql`
      SELECT id, kind, title, body, url, created_at FROM member_notification
       WHERE user_id = ${userId} AND created_at > now() - interval '30 days'
       ORDER BY created_at DESC LIMIT 50`).then(rowsOf),
    listRanWithMe(userId),
    asking ? Promise.resolve([]) : db.execute(sql`
      SELECT r.id::text AS id, u.name, u.picture_url, r.created_at FROM bazi_referral_redemption r
        JOIN "user" u ON u.user_id = r.referee_anon_id
       WHERE r.referrer_anon_id = ${userId} AND r.created_at > now() - interval '30 days'
         AND NOT ${blockedSql(userId, sql`r.referee_anon_id`)} -- a member either side blocked is not listed (owner, 2026-12-03)
       ORDER BY r.created_at DESC LIMIT 20`).then(rowsOf),
    db.execute(sql`SELECT read_at FROM notification_read WHERE user_id = ${userId} LIMIT 1`).then(rowsOf),
    listPairs(userId),
  ])
  const items: CentreItem[] = requestItems(pairs, new Date())
  for (const r of cal) {
    if (r.kind === 'plan_expiry') {
      items.push({ id: `n-${str(r.id)}`, group: 'account', kind: 'plan_expiry', title: str(r.title), body: str(r.body), url: str(r.url) || '/v2/shop', at: isoOf(r.created_at) })
      continue
    }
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
