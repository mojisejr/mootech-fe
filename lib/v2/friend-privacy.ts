// lib/v2/friend-privacy.ts — hide, block and report between friends in the app (CIEL mumate-home-v3-001 slice 19).
// Owner decisions 2026-12-02 (plan revision 1.5), Figma friends-03-manage-sheet (55726:2269):
//   hide    "ซ่อนดวงของฉันจากเพื่อนคนนี้": still friends, but they no longer see my element, match or reading, and
//           cannot read a pair on me; they see ส่วนตัว. Per friend, reversible.
//   block   "บล็อก": neither side finds the other among in-app friends or reads a pair with them any more.
//   report  "รายงานพฤติกรรม": stored for the team; the other side is not told.
// All three act on a MEMBER friend only (a typed birth profile has no person behind it to hide from or block).
// The client always names a friend by MY member_with_friend row id; the member's user_id never leaves the server.
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { matchOffSql, refusedSql, sharesTowardMe } from '@/lib/v2/friend-share'
import type { FriendShare } from '@/features/v2-friends/share'

const rowsOf = (r: unknown): Array<Record<string, unknown>> =>
  Array.isArray(r) ? (r as Array<Record<string, unknown>>) : ((r as { rows?: Array<Record<string, unknown>> })?.rows ?? [])

/** The member behind one of MY friend rows, or null for a typed row / someone else's row. */
export async function memberOfRow(userId: string, rowId: string): Promise<string | null> {
  if (!userId || !rowId) return null
  const [r] = rowsOf(await db.execute(sql`
    SELECT member_id FROM member_with_friend
     WHERE id = ${rowId} AND user_id = ${userId} AND is_member AND member_id <> '' LIMIT 1`))
  return r && typeof r.member_id === 'string' && r.member_id ? r.member_id : null
}

/** SQL: true when `owner` hid their reading from `viewer`, or declined them, or shares nothing with them (slice 33). */
export const hidSql = (owner: unknown, viewer: unknown) =>
  sql`(${hidSwitchSql(owner, viewer)} OR ${refusedSql(owner, viewer)})`
/** SQL: true when `owner` pressed ซ่อนดวงของฉัน for `viewer`, and only that. */
export const hidSwitchSql = (owner: unknown, viewer: unknown) =>
  sql`EXISTS (SELECT 1 FROM friend_privacy fp WHERE fp.user_id = ${owner} AND fp.member_id = ${viewer})`
/** SQL: true when `owner`'s match is not open to `viewer`: hidden as above, or that one choice is off (slice 33). */
export const pairHidSql = (owner: unknown, viewer: unknown) => sql`(${hidSql(owner, viewer)} OR ${matchOffSql(owner, viewer)})`
/** SQL: true when either side blocked the other. */
export const blockedSql = (a: unknown, b: unknown) =>
  sql`EXISTS (SELECT 1 FROM friend_block fb WHERE (fb.user_id = ${a} AND fb.member_id = ${b}) OR (fb.user_id = ${b} AND fb.member_id = ${a}))`

/** SQL: true when `member` asked the engine to delete their account, whether it is still paused (pending) or already
 *  purged (bazi_account_deletion, the engine's table in the same database). A gone member is nobody's friend in the app:
 *  not offered, not linkable, and their birth is not read for anyone (slice 31, revision 2.11). */
export const accountGoneSql = (member: unknown) =>
  sql`EXISTS (SELECT 1 FROM bazi_account_deletion ad WHERE ad.anon_id = ${member} AND ad.status IN ('pending', 'purged'))`

/** Is this member's account deleted or waiting to be? */
export async function accountGone(memberId: string): Promise<boolean> {
  const [r] = rowsOf(await db.execute(sql`SELECT (${accountGoneSql(memberId)}) AS gone`))
  return r?.gone === true
}

/** May `viewer` read `memberId`'s reading (pair or chart)? Not when they hid it from viewer, either blocked, or the account is gone. */
export async function mayReadMember(viewer: string, memberId: string): Promise<boolean> {
  const [r] = rowsOf(await db.execute(sql`SELECT (${hidSql(memberId, viewer)}) AS hid, (${blockedSql(viewer, memberId)}) AS blocked, (${accountGoneSql(memberId)}) AS gone`))
  return !(r?.hid === true || r?.blocked === true || r?.gone === true)
}

/** May `viewer` read a match with `memberId`? As above, and not when that choice is off (slice 33). */
export async function mayPairWith(viewer: string, memberId: string): Promise<boolean> {
  const [r] = rowsOf(await db.execute(sql`SELECT (${pairHidSql(memberId, viewer)}) AS hid, (${blockedSql(viewer, memberId)}) AS blocked, (${accountGoneSql(memberId)}) AS gone`))
  return !(r?.hid === true || r?.blocked === true || r?.gone === true)
}

export type RowPrivacy = { theyHid: boolean; iHid: boolean; blocked: boolean; share: FriendShare | null }
/** For each of MY member rows: did they hide from me (theyHid), did I hide from them (iHid), is either blocked. */
export async function privacyOfMyRows(userId: string): Promise<Map<string, RowPrivacy>> {
  const [answer, shares] = await Promise.all([db.execute(sql`
    SELECT f.id, (${hidSql(sql`f.member_id`, userId)}) AS they_hid, (${hidSwitchSql(userId, sql`f.member_id`)}) AS i_hid,
           (${blockedSql(userId, sql`f.member_id`)}) AS blocked
      FROM member_with_friend f
     WHERE f.user_id = ${userId} AND f.is_member AND f.member_id <> ''`), sharesTowardMe(userId)])
  return new Map(rowsOf(answer).map((r) => [String(r.id), { theyHid: r.they_hid === true, iHid: r.i_hid === true, blocked: r.blocked === true, share: shares.get(String(r.id)) ?? null }]))
}

export async function setHidden(userId: string, memberId: string, hidden: boolean): Promise<void> {
  if (hidden) await db.execute(sql`INSERT INTO friend_privacy (user_id, member_id) VALUES (${userId}, ${memberId}) ON CONFLICT DO NOTHING`)
  else await db.execute(sql`DELETE FROM friend_privacy WHERE user_id = ${userId} AND member_id = ${memberId}`)
}

export async function block(userId: string, memberId: string): Promise<void> {
  await db.execute(sql`INSERT INTO friend_block (user_id, member_id) VALUES (${userId}, ${memberId}) ON CONFLICT DO NOTHING`)
}

export async function report(userId: string, memberId: string, reason: string): Promise<void> {
  await db.execute(sql`INSERT INTO friend_report (reporter_id, reported_member_id, reason) VALUES (${userId}, ${memberId}, ${reason.slice(0, 500)})`)
}
