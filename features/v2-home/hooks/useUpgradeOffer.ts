// features/v2-home/hooks/useUpgradeOffer.ts — the offer behind home's อัพเกรด -50% pill (Home v3 slice 34), or null.
// It leaves the screen by itself when the offer ends, also on a phone that slept through the end.
import { useEffect, useState } from 'react'
import type { MembershipLike } from '@/features/v2-shell/header-badge'
import type { LimitedOffer } from '../limited-offer'
import { readLimitedOffer } from '../read-limited-offer'
import { mayUpgrade, offerForMember } from '../upgrade-offer'

/** a browser timer cannot hold more than about 24 days, so a far end is looked at again every hour */
const LOOK_AGAIN_MS = 60 * 60 * 1000

export function useUpgradeOffer(membership: MembershipLike | null | undefined): LimitedOffer | null {
  const [offer, setOffer] = useState<LimitedOffer | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const may = mayUpgrade(membership)

  useEffect(() => {
    if (!may) return
    let alive = true
    void readLimitedOffer().then((o) => { if (alive) { setNow(Date.now()); setOffer(o) } })
    return () => { alive = false }
  }, [may])

  const endsAt = offer?.endsAt ?? null
  useEffect(() => {
    if (endsAt === null) return
    const look = () => setNow(Date.now())
    const left = Date.parse(endsAt) - Date.now()
    const t = left > 0 ? setTimeout(look, Math.min(left, LOOK_AGAIN_MS)) : undefined
    document.addEventListener('visibilitychange', look)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', look) }
  }, [endsAt, now])

  return offerForMember(offer, membership, now)
}
