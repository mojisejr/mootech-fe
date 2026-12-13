// lib/v2/limited-offer-member.ts — is the Limited time offer for this member? (CIEL mumate-home-v3-001 slice 31)
// The popup and the pill both read /api/v2/limited-offer, so the answer is decided here once, on the server:
//   • the part is open for the member (lib/release/parts, LIMITED_OFFER_OPEN: unset = closed on production);
//   • it would move them UP: a free member, or one whose highest live tier is below the one sold. A paid member
//     whose tier cannot be named is not sold to: selling to somebody who already paid is the mistake that costs;
//   • they have not used the code already. A Pro month outlasts the 14-day offer, but the owner may move its end.
import { sql } from 'drizzle-orm'
import { db as defaultDb } from '@/lib/db'
import { readEntitlement } from '@/lib/payment/repo'
import type { Entitlement } from '@/lib/payment/purchase-gate'
import { tierRank, type TierCode } from '@/lib/v2/tier'

type Db = typeof defaultDb
const rowsOf = (r: unknown): unknown[] => (Array.isArray(r) ? r : ((r as { rows?: unknown[] })?.rows ?? []))

/** PURE: would this offer move a member holding `held` up? */
export function sellsUp(held: Pick<Entitlement, 'isPaid' | 'tier' | 'highestLiveTier'>, offered: TierCode | null): boolean {
  if (!held.isPaid) return true
  const h = tierRank(held.highestLiveTier !== undefined ? held.highestLiveTier : held.tier)
  const o = tierRank(offered)
  return h !== null && o !== null && o > h
}

/** Has this member a redemption of this code, paid or still being paid? */
export async function usedCode(codeId: string, userId: string, db: Db = defaultDb): Promise<boolean> {
  const r = await db.execute(sql`SELECT 1 FROM discount_redemption WHERE code_id = ${codeId} AND user_id = ${userId} LIMIT 1`)
  return rowsOf(r).length > 0
}

export async function offerIsForMember(userId: string, offered: TierCode | null, codeId: string | null, now: Date): Promise<boolean> {
  if (!sellsUp(await readEntitlement(userId, now), offered)) return false
  return codeId === null || !(await usedCode(codeId, userId))
}
