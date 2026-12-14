// lib/v2/friend-link.ts — friends in the app (CIEL mumate-home-v3-001 slice 11, FOMO set 4).
//
// A FRIEND IN THE APP is the other member of an invite-code pair, both ways: whoever redeemed my code, and
// whoever's code I redeemed (bazi_referral_redemption, the engine's table in the same database — lib/taisui
// already reads bazi_referral_code the same way). Nothing is guessed from a typed name or birth date (owner,
// 2026-12-01): a wrong guess would show one member's reading to a stranger.
//
// THE LINK IS A member_with_friend ROW with is_member = true and member_id = the friend's user_id. Those two
// columns have always existed (v1 wrote them; friend-store has written false/'' since the BE move), and the
// friend list, the detail and the result already read a member row's name and photo from the member's own
// `user` row. The row is made only when the member picks that friend, so nobody's list fills up on its own.
//
// 🔴 BIRTH STAYS ON THE SERVER. The picker sees the friend's name and photo; the friend's birth is read from
// their own profile when the engine runs (lib/matching/calculate-flow), and the list/detail routes blank a
// member row's dob/time (owner, 2026-12-01). The copy written into the row at link time only satisfies the
// NOT NULL columns; it is never what the engine uses.
//
// "RAN WITH ME, NOT LOOKED BACK" (04, 06): a partner ran a ดูดวงคู่รัก reading on the row that links to me,
// and I have run none on the row that links to them since. Looking back IS running it — 06's copy says
// "คุณยังไม่ได้ดูกลับ" and its tap fills that friend in — so no seen table is needed, and the partner's result
// (which carries my birth details) is never opened to me.
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { mergeEngineBirth } from '@/lib/bazi-bridge/engine-birth'
import { createFriend, type FriendRowJson } from '@/lib/v2/friend-store'
import { FRIEND_ACTIVITY_KIND } from '@/features/v2-friends/in-app'
import { accountGoneSql, blockedSql, hidSql, hidSwitchSql, mayPairWith, pairHidSql } from '@/lib/v2/friend-privacy'
import { pairOpenSql } from '@/lib/v2/friend-share'
import { releaseOpen } from '@/lib/release/parts'

const rowsOf = (r: unknown): Array<Record<string, unknown>> =>
  Array.isArray(r) ? (r as Array<Record<string, unknown>>) : ((r as { rows?: Array<Record<string, unknown>> })?.rows ?? [])

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/**
 * The partners of `userId`: the other side of every invite-code redemption they are part of, members only.
 * `pair_id` is that redemption's id — the handle the client gets, because a member's user_id is never handed
 * to another member (mumate-member-identity-hardening-001 slice 1, MEMBER_FRIEND_MARKER). Two redemptions
 * between the same two members (each redeemed the other's code) answer with the older one.
 */
function partnersSql(userId: string) {
  return sql`
    SELECT DISTINCT ON (p.id) p.id, p.pair_id FROM (
      SELECT referee_anon_id AS id, id::text AS pair_id, created_at FROM bazi_referral_redemption WHERE referrer_anon_id = ${userId}
      UNION ALL
      SELECT referrer_anon_id AS id, id::text AS pair_id, created_at FROM bazi_referral_redemption WHERE referee_anon_id = ${userId}
    ) p
    JOIN "user" u ON u.user_id = p.id
    WHERE p.id <> ${userId}
      AND NOT ${blockedSql(userId, sql`p.id`)} -- slice 19: a block hides the pair both ways
      AND NOT ${accountGoneSql(sql`p.id`)} -- slice 31: a deleted or paused account is nobody's friend in the app
      AND ${pairOpenSql(userId, sql`p.id`)} -- slice 33: a declined pair, or one not accepted by both yet, is not friends
    ORDER BY p.id, p.created_at`
}

export type InAppFriend = {
  /** the friend's user_id — server side only, never sent to the client */
  memberId: string
  /** the invite-code pair's id — what the client holds and sends back to link */
  pairId: string
  name: string
  pictureUrl: string
  /** my member_with_friend row that already links to them, or null when not picked yet */
  friendRowId: string | null
}

/** `forPair`: the picker's list, only friends whose match is open to me. Off for linking a row: a friend who shares little
 *  is still a friend, and the row is where I choose what they see of me (slice 33; declined pairs never get here). */
export async function listInAppFriends(userId: string, forPair = true): Promise<InAppFriend[]> {
  if (!releaseOpen('inAppFriends', userId)) return [] // slice 30: closed on production until opened; linkInAppFriend reads this list too
  const rows = rowsOf(await db.execute(sql`
    SELECT u.user_id, p.pair_id, u.name, u.surname, u.picture_url,
           (SELECT f.id FROM member_with_friend f
             WHERE f.user_id = ${userId} AND f.is_member AND f.member_id = u.user_id
             ORDER BY f.create_at LIMIT 1) AS friend_row_id
      FROM (${partnersSql(userId)}) p
      JOIN "user" u ON u.user_id = p.id
     WHERE NOT ${forPair ? pairHidSql(sql`u.user_id`, userId) : hidSwitchSql(sql`u.user_id`, userId)} -- slice 19: a friend who hid their reading from me cannot be picked
     ORDER BY u.name NULLS LAST`))
  return rows.map((r) => ({
    memberId: str(r.user_id),
    pairId: str(r.pair_id),
    name: [str(r.name), str(r.surname)].filter(Boolean).join(' ').trim(),
    pictureUrl: str(r.picture_url),
    friendRowId: str(r.friend_row_id) || null,
  }))
}

export type RanWithMe = {
  /** server side only */
  memberId: string
  pairId: string
  /** first name only, as the design writes it ("แพรวาดูดวงคู่กับคุณแล้ว") */
  name: string
  pictureUrl: string
  /** the score the partner saw, or null when their stored result has none */
  percent: number | null
  grade: string | null
  at: string
}

/** Read percent/grade from a stored log_matching.result — `{ pairMatch: { overall } }`; anything else is null. */
export function overallOf(raw: unknown): { percent: number | null; grade: string | null } {
  try {
    const blob = typeof raw === 'string' ? JSON.parse(raw) : raw
    const o = blob?.pairMatch?.overall
    const percent = typeof o?.percent === 'number' && Number.isFinite(o.percent) ? o.percent : null
    const grade = typeof o?.grade === 'string' && o.grade ? o.grade : null
    return { percent, grade }
  } catch {
    return { percent: null, grade: null }
  }
}

/** Partners whose latest ดูดวงคู่รัก on me I have not answered with my own run since. Newest first. */
export async function listRanWithMe(userId: string): Promise<RanWithMe[]> {
  if (!releaseOpen('inAppFriends', userId)) return []
  const rows = rowsOf(await db.execute(sql`
    SELECT DISTINCT ON (um.user_id)
           um.user_id AS by_id, p.pair_id, um.create_at, lm.result, u.name, u.picture_url
      FROM (${partnersSql(userId)}) p
      JOIN user_matching um ON um.user_id = p.id
      JOIN member_with_friend f ON f.id = um.friend_id AND f.user_id = um.user_id
                               AND f.is_member AND f.member_id = ${userId}
      JOIN log_matching lm ON lm.matching_id = um.id
      JOIN "user" u ON u.user_id = um.user_id
     WHERE um.matching_type = 'LOVE'
       AND NOT ${pairHidSql(sql`um.user_id`, userId)}
       AND NOT EXISTS (
             SELECT 1 FROM user_matching um2
               JOIN member_with_friend f2 ON f2.id = um2.friend_id AND f2.user_id = um2.user_id
              WHERE um2.user_id = ${userId} AND f2.is_member AND f2.member_id = um.user_id
                AND um2.matching_type = um.matching_type AND um2.create_at >= um.create_at)
     ORDER BY um.user_id, um.create_at DESC`))
  return rows
    .map((r) => ({
      memberId: str(r.by_id),
      pairId: str(r.pair_id),
      name: str(r.name).trim(),
      pictureUrl: str(r.picture_url),
      ...overallOf(r.result),
      at: str(r.create_at),
    }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
}

export type LinkOutcome =
  | { ok: true; friend: { id: string; name: string; surname: string; picture_url: string } }
  | { ok: false; reason: 'not-a-friend' | 'no-birth' }
  | { ok: false; reason: 'quota'; body: { code: number; message: string; error: 'Error' } }

/**
 * Pick an in-app friend by pair id: return my row that links to them, making it on first pick. The pair is
 * looked up among the SESSION user's own pairs, so an id typed into the request cannot link a stranger.
 */
export async function linkInAppFriend(userId: string, pairId: string, now?: Date): Promise<LinkOutcome> {
  const friends = await listInAppFriends(userId, false)
  const hit = friends.find((f) => f.pairId === pairId)
  if (!hit) return { ok: false, reason: 'not-a-friend' }
  const memberId = hit.memberId
  const answer = (id: string) => ({
    ok: true as const,
    friend: { id, name: hit.name, surname: '', picture_url: hit.pictureUrl },
  })
  if (hit.friendRowId) return answer(hit.friendRowId)

  const [u] = rowsOf(await db.execute(sql`
    SELECT name, surname, picture_url, dob, "time", is_remember_time, gender, place_name
      FROM "user" WHERE user_id = ${memberId} LIMIT 1`))
  if (!u) return { ok: false, reason: 'not-a-friend' }
  const birth = await mergeEngineBirth(memberId, {
    name: str(u.name), dob: str(u.dob), time: str(u.time), gender: str(u.gender) || null,
    place_name: str(u.place_name), is_remember_time: u.is_remember_time === true,
  })
  const dob = str(birth.dob).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return { ok: false, reason: 'no-birth' }
  const remembers = birth.is_remember_time === true && /^\d{2}:\d{2}/.test(str(birth.time))

  const out = await createFriend({
    userId,
    name: str(u.name) || null,
    surname: str(u.surname) || null,
    gender: str(u.gender) || null,
    dob,
    time: remembers ? str(birth.time).slice(0, 5) : '',
    isRememberTime: remembers,
    pictureUrl: str(u.picture_url) || null,
    memberId,
    now,
  })
  if (!out.ok) return out
  return answer((out.row as FriendRowJson).id)
}

/**
 * The birth the engine uses for a member friend: their own current profile, never the row's copy.
 * null when the row is not a member row or the member has no usable birth date.
 */
export async function memberFriendBirth(memberId: string, viewerId?: string): Promise<{ name: string; gender: string; dob: string; time: string } | null> {
  if (!memberId) return null
  // slice 19: a friend who hid their reading from the viewer, or a block either way, gives no birth to read
  if (viewerId && !(await mayPairWith(viewerId, memberId))) return null
  const [u] = rowsOf(await db.execute(sql`
    SELECT name, dob, "time", is_remember_time, gender, place_name FROM "user" WHERE user_id = ${memberId} LIMIT 1`))
  if (!u) return null
  const birth = await mergeEngineBirth(memberId, {
    name: str(u.name), dob: str(u.dob), time: str(u.time), gender: str(u.gender) || null,
    place_name: str(u.place_name), is_remember_time: u.is_remember_time === true,
  })
  const dob = str(birth.dob).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null
  const time = birth.is_remember_time === true && /^\d{2}:\d{2}/.test(str(birth.time)) ? str(birth.time).slice(0, 5) : ''
  return { name: str(u.name), gender: str(u.gender), dob, time }
}

/**
 * FOMO 13: true when `matchingId` is the session user's own reading on a member row and that friend has run no
 * reading of the same type on them since it. The friend's side of 04/06 ("ran with me, not looked back"), read
 * from the reader's side. Anything else, a stranger's id included, is false.
 */
export async function friendHasNotLookedBack(userId: string, matchingId: string): Promise<boolean> {
  if (!userId || !matchingId) return false
  const [r] = rowsOf(await db.execute(sql`
    SELECT 1 AS waiting
      FROM user_matching um
      JOIN member_with_friend f ON f.id = um.friend_id AND f.user_id = um.user_id AND f.is_member
     WHERE um.id = ${matchingId} AND um.user_id = ${userId} AND f.member_id <> ''
       AND NOT EXISTS (
             SELECT 1 FROM user_matching um2
               JOIN member_with_friend f2 ON f2.id = um2.friend_id AND f2.user_id = um2.user_id
              WHERE um2.user_id = f.member_id AND f2.is_member AND f2.member_id = ${userId}
                AND um2.matching_type = um.matching_type AND um2.create_at >= um.create_at)
     LIMIT 1`))
  return !!r
}

/**
 * FOMO 03: my invite-code friends who opened today's fortune AND whose latest friend_activity consent is on.
 * "Opened today" is the home fortune cache row (one per member) whose key ends with today's Bangkok date, the
 * same signal 02 counts. The switch is off by default: no consent row, or a latest row that is off, hides the
 * friend (owner, 2026-12-01). Newest open first, at most three; first name and photo only, never an id.
 */
export async function listFriendsOpenedToday(userId: string, day: string): Promise<Array<{ name: string; pictureUrl: string }>> {
  if (!userId || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return []
  if (!releaseOpen('inAppFriends', userId)) return []
  const rows = rowsOf(await db.execute(sql`
    SELECT u.name, u.picture_url
      FROM (${partnersSql(userId)}) p
      JOIN "user" u ON u.user_id = p.id
      JOIN bazi_home_fortune_cache c ON c.user_id = p.id AND c.cache_key LIKE ${'%|' + day}
     WHERE NOT ${hidSql(sql`p.id`, userId)} -- slice 31: a friend who hid their reading from me, or shares nothing, is not shown opening it
       AND (SELECT bc.accepted FROM bazi_consent bc
             WHERE bc.anon_id = p.id AND bc.kind = ${FRIEND_ACTIVITY_KIND}
             ORDER BY bc.created_at DESC LIMIT 1) IS TRUE
     ORDER BY c.updated_at DESC
     LIMIT 3`))
  return rows
    .map((r) => ({ name: str(r.name).trim(), pictureUrl: str(r.picture_url) }))
    .filter((f) => f.name)
}
