// ปีชง 2570 (revision 0.14): the Pro yearly offer at the end of the page. The price is payment_package's
// (features/v2-shop/packages.ts: no price is typed into a screen); the discount code is the owner's and comes
// from the server env TAISUI_PRO_CODE, so no code name sits in this public repository. With no code, or a
// malformed one, the page sells Pro at its list price.
// 2026-12-16 (plan 0.17): the sale price and the percent come from priceFor, the checkout's own quote, so the page
// can no longer say 50% while the code gives 25%. A code the checkout would refuse leaves the page at list price.
import type { ProOffer } from '@/features/v2-taisui/components/taisui-motion'

export const TAISUI_PRO_PACKAGE = 'V2_PRO_YEARLY'
const CODE_RE = /^[A-Za-z0-9_-]{3,40}$/

export type ProQuote = { listSatang: number; amountSatang: number } | null

/** A code that looks right, or null. The page asks priceFor only for such a code. */
export function proCodeFrom(code: string | undefined): string | null {
  return typeof code === 'string' && CODE_RE.test(code.trim()) ? code.trim() : null
}

export function proOfferFrom(row: { amount?: unknown; is_active?: unknown } | null, code: string | undefined, quote: ProQuote = null): ProOffer {
  const ok = proCodeFrom(code)
  const amount = row && row.is_active !== false ? Number(row.amount) : NaN
  const price = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : null
  const real = !!ok && price !== null && !!quote && quote.listSatang > 0 && quote.amountSatang > 0 && quote.amountSatang < quote.listSatang
  const sale = real ? quote!.amountSatang / 100 : null
  const percentOff = real ? Math.round((1 - quote!.amountSatang / quote!.listSatang) * 100) : null
  const q = new URLSearchParams({ package_code: TAISUI_PRO_PACKAGE })
  if (real) q.set('code', ok as string)
  return { href: `/v2/shop/checkout?${q.toString()}`, price, sale, percentOff, discounted: real }
}

// The owner's Pro card image (Drive, 2026-12-16) prints its numbers into the picture: Pro yearly 1,590 for 1,193,
// 25% off. It is shown only while the live offer says the same; any other offer gets the text card with real numbers.
export const PRO_AD_IMAGE = { src: '/images/v2/taisui/ad-pro-25.webp', list: 1590, sale: 1193, percentOff: 25 } as const
export const PLANNER_AD_IMAGE = '/images/v2/taisui/ad-planner.webp'
export function proImageFits(o: ProOffer): boolean {
  return o.discounted && o.price === PRO_AD_IMAGE.list && o.percentOff === PRO_AD_IMAGE.percentOff && o.sale !== null && Math.round(o.sale) === PRO_AD_IMAGE.sale
}
