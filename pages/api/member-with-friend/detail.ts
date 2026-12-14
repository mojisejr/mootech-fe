// MIGRATED from NestJS GET /member-with-friend/detail  (Phase 1 DB-CRUD batch, #mootech-fullstack-supabase-fold)
// Pure read -> Supabase via Drizzle. Parity target: MemberWithFriendService.getMemberWithFriendById.
// No usage gate. If the friend is a registered member (is_member=true), the profile fields are
// pulled from the linked `user` row (member_id) instead of the local copy; otherwise return the row.
import type { NextApiRequest, NextApiResponse } from 'next'
import { and, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { memberWithFriend, user } from '@/lib/db/schema'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { MEMBER_FRIEND_MARKER } from '@/lib/v2/friend-store'
import { accountGone } from '@/lib/v2/friend-privacy'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  // hardening slice 1: a friend row is found only among the CALLER's own (it used to be any row by id).
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  try {
    const id = (req.query.id as string) ?? ''

    const [row] = await db
      .select()
      .from(memberWithFriend)
      .where(and(eq(memberWithFriend.id, id), eq(memberWithFriend.userId, who.userId)))
      .limit(1)

    if (!row) return res.status(200).json(null)

    if (row.isMember === true) {
      const [friend] = await db
        .select()
        .from(user)
        .where(eq(user.userId, row.memberId))
        .limit(1)
      // slice 31: a member friend whose account is gone answers like a row that does not exist; the row's own copy
      // of their birth is never sent
      if (!friend || (await accountGone(row.memberId))) return res.status(200).json(null)
      return res.status(200).json({
        id: row.id,
        user_id: row.userId,
        name: friend.name,
        surname: friend.surname,
        picture_url: friend.pictureUrl,
        create_at: row.createAt,
        update_at: row.updateAt,
        // slice 11 (owner, 2026-12-01): a member friend's birth stays on the server — the engine reads it
        // from their own profile (lib/matching/calculate-flow); the member who picked them sees name + photo.
        dob: '',
        time: '',
        is_remember_time: false,
        gender: friend.gender,
        place_name: '', // slice 31: a member's place is their birth province, which stays on the server
        is_member: true,
        // not the friend's user_id (hardening slice 1): clients only test it against ''
        member_id: MEMBER_FRIEND_MARKER,
      })
    }

    // non-member: return the local row in NestJS entity shape
    return res.status(200).json({
      id: row.id,
      user_id: row.userId,
      name: row.name,
      surname: row.surname,
      picture_url: row.pictureUrl,
      create_at: row.createAt,
      update_at: row.updateAt,
      dob: row.dob,
      time: row.time,
      is_remember_time: row.isRememberTime,
      gender: row.gender,
      place_name: row.placeName,
      is_member: row.isMember,
      member_id: row.memberId ? MEMBER_FRIEND_MARKER : '',
      is_notify: row.isNotify,
    })
  } catch (e: any) {
    return res.status(500).json({ error: e?.message ?? 'internal error' })
  }
}
