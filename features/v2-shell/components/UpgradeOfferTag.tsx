// features/v2-shell/components/UpgradeOfferTag.tsx — Figma's "อัพเกรด -50%" pill on the avatar (Home v3 slice 34,
// header group 55755:930): a dashed ring round the photo, a lime "★ อัพเกรด" under it, the discount at its top right.
// It says the Limited time popup's offer again and goes to the same checkout; who sees it is decided in
// features/v2-home/upgrade-offer.ts. It sits over the avatar, so the tools row never reflows because of it.
import Link from 'next/link'
import type { ReactNode } from 'react'

export type UpgradeOfferView = {
  /** from the server's own price; 0 or less draws no discount badge */
  percentOff: number
  /** the popup's checkout link */
  href: string
  onTap?: () => void
}

export function UpgradeOfferTag({ offer, children }: { offer: UpgradeOfferView; children: ReactNode }) {
  const off = offer.percentOff > 0 ? `-${offer.percentOff}%` : null
  return (
    <span className="relative size-10 shrink-0">
      {children}
      <span aria-hidden className="pointer-events-none absolute -inset-1 rounded-full border-2 border-dashed border-[#8E97A6]" />
      {/* the link's box covers the avatar too, so only its two painted parts take a tap: the photo still opens โปรไฟล์ */}
      <Link
        href={offer.href}
        onClick={offer.onTap}
        data-testid="header-upgrade-offer"
        aria-label={off ? `อัพเกรด ลด ${offer.percentOff}%` : 'อัพเกรด'}
        className="pointer-events-none absolute inset-0 font-ibm"
      >
        <span className="pointer-events-auto absolute -left-3 top-8 flex h-6 w-16 items-center justify-center gap-[3px] rounded-full border-[1.5px] border-white bg-v3-lime text-[11px] font-bold leading-none text-v3-navy before:absolute before:-bottom-2 before:-left-2 before:-right-2 before:top-0 before:content-['']">
          <svg aria-hidden width="8" height="8" viewBox="0 0 10 10" fill="currentColor"><path d="M5 0l1.5 3.2 3.5.4-2.6 2.4.7 3.5L5 7.8 1.9 9.5l.7-3.5L0 3.6l3.5-.4z" /></svg>
          อัพเกรด
        </span>
        {off && (
          <span data-testid="header-upgrade-off" className="pointer-events-auto absolute -right-3 -top-3.5 grid h-[22px] min-w-[39px] place-items-center rounded-full border-[1.5px] border-white bg-[#E5484D] px-1.5 text-[11px] font-bold leading-none text-white">{off}</span>
        )}
      </Link>
    </span>
  )
}
