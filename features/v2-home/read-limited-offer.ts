// features/v2-home/read-limited-offer.ts — the one browser read of the Limited time offer: the popup and the home
// pill (slice 34) both use it, so they cannot show two prices. A read that fails is no offer, never half of one.
import { LIMITED_OFFER_HREF, parseOffer, type LimitedOffer } from './limited-offer'

export async function readLimitedOffer(): Promise<LimitedOffer | null> {
  try {
    const res = await fetch(LIMITED_OFFER_HREF)
    return res.ok ? parseOffer(await res.json().catch(() => null)) : null
  } catch { return null }
}
