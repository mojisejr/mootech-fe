// lib/v2/friend-share.ts — friend requests, and what each friend may see (CIEL mumate-home-v3-001 slice 33).
// Figma page Notifications (55717:177576): signing up with a member's invite code raises a friend request; accepting
// it means choosing what that friend sees (PDPA); declining is not told to the other side.
//
// BOTH SIDES CHOOSE. The request is raised by the sign-up, not by a person, so each of the two is asked, and they are
// friends once both have accepted: nobody's birth day or element is shown on the other's word alone.
// A pair already linked (a member_with_friend row either way) before this opened stays friends, sharing what it shares today.
//
// Closed on production until the owner opens it (lib/release/parts, FRIEND_REQUESTS_OPEN). Two questions, kept apart:
//   requestsOpen(me)   am I asked, and does an unanswered pair wait? Only while the part is open for me.
//   shareRecorded()    is the table in use here at all? Never set on production → its table is not read, so a release
//                      can carry this code before migration 0047 has run. Once set to anything, 'off' included, what a
//                      member has already chosen keeps being honoured, whoever is looking. To close it, set 'off'.
import { sql, type SQL } from 'drizzle-orm'
import { db } from '@/lib/db'
import { releaseAudience, releaseOpen, releaseSet } from '@/lib/release/parts'
import type { FriendShare } from '@/features/v2-friends/share'

const rowsOf = (r: unknown): Array<Record<string, unknown>> =>
  Array.isArray(r) ? (r as Array<Record<string, unknown>>) : ((r as { rows?: Array<Record<string, unknown>> })?.rows ?? [])

export const SHARE_ALL: FriendShare = { element: true, birthday: true, match: true }

/** Are friend requests open for this member? They need friends in the app to be open too. */
export function requestsOpen(userId: string): boolean {
  return releaseOpen('friendRequests', userId) && releaseOpen('inAppFriends', userId)
}
/** Is the friend_share table in use on this server? */
export const shareRecorded = (): boolean => releaseSet('friendRequests')

const NEVER = sql`false`

/** SQL: `owner` declined `viewer`, or shares nothing with them at all. */
export function refusedSql(owner: unknown, viewer: unknown): SQL {
  if (!shareRecorded()) return NEVER
  return sql`EXISTS (SELECT 1 FROM friend_share fs WHERE fs.user_id = ${owner} AND fs.member_id = ${viewer}
                       AND (NOT fs.accepted OR NOT (fs.share_element OR fs.share_birthday)))`
}
/** SQL: `owner` does not let `viewer` read a match with them. */
export function matchOffSql(owner: unknown, viewer: unknown): SQL {
  if (!shareRecorded()) return NEVER
  return sql`EXISTS (SELECT 1 FROM friend_share fs WHERE fs.user_id = ${owner} AND fs.member_id = ${viewer} AND NOT fs.share_match)`
}
/** SQL: either of the two declined the other. */
function declinedSql(a: unknown, b: unknown): SQL {
  return sql`EXISTS (SELECT 1 FROM friend_share fs WHERE NOT fs.accepted
                       AND ((fs.user_id = ${a} AND fs.member_id = ${b}) OR (fs.user_id = ${b} AND fs.member_id = ${a})))`
}
const linkedSql = (a: unknown, b: unknown): SQL =>
  sql`EXISTS (SELECT 1 FROM member_with_friend fl WHERE fl.is_member
                AND ((fl.user_id = ${a} AND fl.member_id = ${b}) OR (fl.user_id = ${b} AND fl.member_id = ${a})))`

/** SQL: may `viewer` and their invite-code partner `other` be friends in the app, as far as requests go? */
export function pairOpenSql(viewer: string, other: unknown): SQL {
  if (!shareRecorded()) return sql`true`
  const audience = releaseAudience('friendRequests')
  // Closed for me. A pair I share with a member it IS open for still waits for both: they are asked, so I may not go ahead alone.
  const unasked = requestsOpen(viewer) ? NEVER
    : Array.isArray(audience) && audience.length > 0 ? sql`${other} NOT IN (${sql.join(audience.map((id) => sql`${id}`), sql`, `)})` : sql`true`
  return sql`(NOT ${declinedSql(viewer, other)} AND (${unasked} OR ${linkedSql(viewer, other)}
              OR (SELECT count(*) FROM friend_share fs WHERE fs.accepted
                   AND ((fs.user_id = ${viewer} AND fs.member_id = ${other}) OR (fs.user_id = ${other} AND fs.member_id = ${viewer}))) = 2))`
}

/** What `owner` lets `viewer` see. No answer recorded → what friends in the app see today. */
export async function shareOf(owner: string, viewer: string): Promise<FriendShare> {
  if (!shareRecorded()) return SHARE_ALL
  const [r] = rowsOf(await db.execute(sql`
    SELECT share_element, share_birthday, share_match FROM friend_share WHERE user_id = ${owner} AND member_id = ${viewer} LIMIT 1`))
  return r ? { element: r.share_element === true, birthday: r.share_birthday === true, match: r.share_match === true } : SHARE_ALL
}

/** What each member behind one of MY friend rows lets me see, by my row id. Only rows with an answer are listed. */
export async function sharesTowardMe(userId: string): Promise<Map<string, FriendShare>> {
  if (!shareRecorded()) return new Map()
  const rows = rowsOf(await db.execute(sql`
    SELECT f.id, fs.share_element, fs.share_birthday, fs.share_match
      FROM member_with_friend f JOIN friend_share fs ON fs.user_id = f.member_id AND fs.member_id = f.user_id
     WHERE f.user_id = ${userId} AND f.is_member AND f.member_id <> ''`))
  return new Map(rows.map((r) => [String(r.id), { element: r.share_element === true, birthday: r.share_birthday === true, match: r.share_match === true }]))
}

/** Change what one friend sees of me, later on. Never changes an answer already given. */
export async function setShare(userId: string, memberId: string, s: FriendShare): Promise<void> {
  await db.execute(sql`
    INSERT INTO friend_share (user_id, member_id, accepted, share_element, share_birthday, share_match)
    VALUES (${userId}, ${memberId}, true, ${s.element}, ${s.birthday}, ${s.match})
    ON CONFLICT (user_id, member_id) DO UPDATE
       SET share_element = EXCLUDED.share_element, share_birthday = EXCLUDED.share_birthday, share_match = EXCLUDED.share_match`)
}

export type RequestState = 'pending' | 'waiting' | 'friends' | 'declined' | 'linked'
/** Where a pair stands for me. PURE. 'linked' = friends since before requests, never asked. 'waiting' = I accepted and
 *  the other side has not; it is the same whether they declined or have not answered, so a decline is never told. */
export function requestState(p: { mine: boolean | null; theirs: boolean | null; linked: boolean }): RequestState {
  if (p.mine === false) return 'declined'
  if (p.linked && p.theirs === null) return 'linked' // friends already; choosing what to share later is not a new friendship
  if (p.mine === true) return p.theirs === true ? 'friends' : 'waiting'
  return p.linked ? 'linked' : 'pending'
}

export type FriendPair = {
  /** server side only */
  memberId: string
  pairId: string
  name: string
  pictureUrl: string
  /** true: they signed up with MY code; false: I signed up with theirs */
  invitedByMe: boolean
  state: RequestState
  share: FriendShare
  joinedAt: unknown
  decidedAt: unknown
}

/** Every invite-code partner of mine with where the request stands, or only the pair named. Empty while closed for me. */
export async function listPairs(userId: string, pairId?: string): Promise<FriendPair[]> {
  if (!requestsOpen(userId)) return []
  const rows = rowsOf(await db.execute(sql`
    SELECT p.id, p.pair_id, p.invited_by_me, p.created_at, u.name, u.picture_url,
           s.accepted AS mine, CASE WHEN s.accepted AND t.accepted THEN GREATEST(s.decided_at, t.decided_at) ELSE s.decided_at END AS decided_at, s.share_element, s.share_birthday, s.share_match, t.accepted AS theirs,
           (${linkedSql(userId, sql`p.id`)}) AS linked
      FROM (SELECT DISTINCT ON (x.id) x.id, x.pair_id, x.invited_by_me, x.created_at FROM (
              SELECT referee_anon_id AS id, id::text AS pair_id, true AS invited_by_me, created_at FROM bazi_referral_redemption WHERE referrer_anon_id = ${userId}
              UNION ALL
              SELECT referrer_anon_id AS id, id::text AS pair_id, false AS invited_by_me, created_at FROM bazi_referral_redemption WHERE referee_anon_id = ${userId}
            ) x ORDER BY x.id, x.created_at) p
      JOIN "user" u ON u.user_id = p.id
      LEFT JOIN friend_share s ON s.user_id = ${userId} AND s.member_id = p.id
      LEFT JOIN friend_share t ON t.user_id = p.id AND t.member_id = ${userId}
     WHERE p.id <> ${userId}
       AND NOT EXISTS (SELECT 1 FROM friend_block fb WHERE (fb.user_id = ${userId} AND fb.member_id = p.id) OR (fb.user_id = p.id AND fb.member_id = ${userId}))
       ${pairId ? sql`AND p.pair_id = ${pairId}` : sql``}
     ORDER BY (s.accepted IS NULL) DESC, p.created_at DESC -- the unanswered first, so a limit never hides one
     LIMIT 100`))
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const bool = (v: unknown) => (typeof v === 'boolean' ? v : null)
  return rows.map((r) => {
    const mine = bool(r.mine)
    return {
      memberId: str(r.id),
      pairId: str(r.pair_id),
      name: str(r.name).trim(),
      pictureUrl: str(r.picture_url),
      invitedByMe: r.invited_by_me === true,
      state: requestState({ mine, theirs: bool(r.theirs), linked: r.linked === true }),
      share: mine === null ? SHARE_ALL : { element: r.share_element === true, birthday: r.share_birthday === true, match: r.share_match === true },
      joinedAt: r.created_at,
      decidedAt: r.decided_at,
    }
  })
}

export type AnswerOutcome = { ok: true; state: RequestState; /** server side only */ memberId: string } | { ok: false; reason: 'not-found' | 'already-friends' }

/**
 * Accept or decline one request. The pair is looked up among the SESSION member's own, so a typed id reaches nobody.
 * Declining somebody who is already a friend is not this: hide, remove and block in the manage sheet are.
 */
export async function answerRequest(userId: string, pairId: string, accept: boolean, share: FriendShare): Promise<AnswerOutcome> {
  const pair = (await listPairs(userId, pairId))[0]
  if (!pair) return { ok: false, reason: 'not-found' }
  if (!accept && (pair.state === 'friends' || pair.state === 'linked')) return { ok: false, reason: 'already-friends' }
  await db.execute(sql`
    INSERT INTO friend_share (user_id, member_id, accepted, share_element, share_birthday, share_match)
    VALUES (${userId}, ${pair.memberId}, ${accept}, ${share.element}, ${share.birthday}, ${share.match})
    ON CONFLICT (user_id, member_id) DO UPDATE
       SET accepted = EXCLUDED.accepted, share_element = EXCLUDED.share_element, share_birthday = EXCLUDED.share_birthday,
           share_match = EXCLUDED.share_match, decided_at = now()`)
  const after = (await listPairs(userId, pairId))[0]
  return { ok: true, state: after?.state ?? (accept ? 'waiting' : 'declined'), memberId: pair.memberId }
}
