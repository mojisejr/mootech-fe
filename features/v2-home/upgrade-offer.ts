// features/v2-home/upgrade-offer.ts — who sees home's อัพเกรด -50% pill (Home v3 slice 34). PURE.
// The popup's offer, shown to a member it would move UP: a free member, or a Plus member when Pro is on offer.
// A member whose tier we cannot tell (still loading, a failed read, paid with no name) sees no pill: selling to
// somebody who has already paid is the mistake that costs (features/v2-shell/header-badge.ts).
import { tierRank } from '@/lib/v2/tier'
import type { MembershipLike } from '@/features/v2-shell/header-badge'
import type { LimitedOffer } from './limited-offer'

/** worth reading the offer for this member at all */
export function mayUpgrade(m: MembershipLike | null | undefined): boolean {
  if (!m) return false
  return m.isPaid === false || (m.isPaid === true && m.tier === 'PLUS')
}

export function offerForMember(offer: LimitedOffer | null, m: MembershipLike | null | undefined, now: number): LimitedOffer | null {
  if (!offer || !mayUpgrade(m)) return null
  if (offer.endsAt !== null && !(Date.parse(offer.endsAt) > now)) return null
  if (m?.isPaid === false) return offer
  const held = tierRank(m?.tier)
  const sold = tierRank(offer.tier)
  return held !== null && sold !== null && sold > held ? offer : null
}
