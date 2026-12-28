// features/v2-home/read-limited-offer.ts — the one browser read of the Limited time offer: the popup and the home
// pill (slice 34) both use it, so they cannot show two prices. A read that fails is no offer, never half of one.
import { LIMITED_OFFER_HREF, parseOffer, type LimitedOffer } from './limited-offer'

export async function readLimitedOffer(): Promise<LimitedOffer | null> {
  try {
    const res = await fetch(LIMITED_OFFER_HREF)
    return res.ok ? parseOffer(await res.json().catch(() => null)) : null
  } catch { return null }
}

/** Tell the server the renewal pop-up is on the screen now. This starts the member's own clock (once), and the
 *  answer carries its end. A call that fails is no offer: the pop-up is not shown without a clock behind it. */
export async function showRenewalOffer(): Promise<LimitedOffer | null> {
  try {
    const res = await fetch(LIMITED_OFFER_HREF, { method: 'PUT' })
    const offer = res.ok ? parseOffer(await res.json().catch(() => null)) : null
    return offer?.renewal?.started ? offer : null
  } catch { return null }
}
