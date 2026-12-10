// lib/v2/friend-match.ts — each friend row's latest compatibility percent and element (CIEL mumate-home-v3-001 slice 16).
// Figma friends-01-list (55726:1555) shows "คู่ชะตา N%" per friend and filters by element. Both come only from a
// reading the member already ran on that row: user_matching.friend_id is the member_with_friend row, and the
// stored log_matching.result carries pairMatch.overall.percent and the friend's elementTh (`you`). A friend with
// no reading shows neither — nothing is guessed from a name or a birth date. Only the percent, grade and element
// leave the server; no birth.
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { privacyOfMyRows } from '@/lib/v2/friend-privacy'

const rowsOf = (r: unknown): Array<Record<string, unknown>> =>
  Array.isArray(r) ? (r as Array<Record<string, unknown>>) : ((r as { rows?: Array<Record<string, unknown>> })?.rows ?? [])

export type FriendMatch = { friendId: string; percent: number | null; grade: string | null; elementTh: string | null; private?: boolean; iHid?: boolean }

/** Read percent, grade and the friend's element from one stored result. PURE */
export function matchOf(raw: unknown): { percent: number | null; grade: string | null; elementTh: string | null } {
  try {
    const blob = typeof raw === 'string' ? JSON.parse(raw) : raw
    const o = blob?.pairMatch?.overall
    const percent = typeof o?.percent === 'number' && Number.isFinite(o.percent) ? Math.round(o.percent) : null
    const grade = typeof o?.grade === 'string' && o.grade ? o.grade : null
    const el = blob?.pairMatch?.persons?.b?.elementTh ?? blob?.you?.elementTh
    const elementTh = typeof el === 'string' && el.trim() ? el.trim() : null
    return { percent, grade, elementTh }
  } catch {
    return { percent: null, grade: null, elementTh: null }
  }
}

/** The member's own friend rows that have a love reading: the newest reading per row. */
export async function listFriendMatches(userId: string): Promise<FriendMatch[]> {
  const rows = rowsOf(await db.execute(sql`
    SELECT DISTINCT ON (um.friend_id) um.friend_id, lm.result
      FROM user_matching um
      JOIN member_with_friend f ON f.id = um.friend_id AND f.user_id = um.user_id
      JOIN log_matching lm ON lm.matching_id = um.id AND lm.user_id = um.user_id
     WHERE um.user_id = ${userId} AND um.matching_type = 'LOVE'
     ORDER BY um.friend_id, um.create_at DESC`))
  const found = rows
    .map((r) => ({ friendId: String(r.friend_id ?? ''), ...matchOf(r.result) }))
    .filter((m) => m.friendId && (m.percent !== null || m.elementTh !== null))
  // slice 19: a member friend who hid their reading from me → ส่วนตัว (no percent, no element); my own choice rides along
  // slice 33: unreadable → the route answers 503 and the list shows no percent; it used to show them all
  const privacy = await privacyOfMyRows(userId)
  const out: FriendMatch[] = found.map((m) => {
    const pv = privacy.get(m.friendId)
    if (!pv) return m
    if (pv.theyHid) return { friendId: m.friendId, percent: null, grade: null, elementTh: null, private: true, iHid: pv.iHid }
    // slice 33: what they chose to share with me
    const match = pv.share?.match === false ? { percent: null, grade: null } : null
    return { ...m, ...match, ...(pv.share?.element === false ? { elementTh: null } : null), iHid: pv.iHid }
  })
  for (const [id, pv] of Array.from(privacy.entries())) {
    if (!out.some((m) => m.friendId === id) && (pv.theyHid || pv.iHid)) out.push({ friendId: id, percent: null, grade: null, elementTh: null, private: pv.theyHid, iHid: pv.iHid })
  }
  return out.filter((m) => !privacy.get(m.friendId)?.blocked)
}
