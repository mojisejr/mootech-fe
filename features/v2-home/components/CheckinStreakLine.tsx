// features/v2-home/components/CheckinStreakLine.tsx — FOMO 01 on home, the strip under the greeting (Home v3 slice 3).
// Figma FOMO page note 01 ("แถบใต้คำทักทาย"): the strip rotates its messages; slice 3 brings the check-in one,
// "เช็คอินมาแล้ว N วันติด อย่าให้ขาดวันนี้". It shows only while the streak is alive and today is not yet
// checked in (features/v2-home/fomo-qi.ts) and opens the check-in screen. Slice 4 adds the free-siamsi message
// to this same strip.
import Link from 'next/link'

import { CHECKIN_HREF, streakLine } from '../fomo-qi'

function FlameIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12.6 2.2c.3 2.6-.8 4.3-2.2 5.9C9 9.7 7.5 11.3 7.5 14a4.5 4.5 0 0 0 9 0c0-1.3-.4-2.4-1-3.3-.2 1.2-.9 2.1-1.9 2.4.6-2.9-.2-6.6-1-10.9Z" />
    </svg>
  )
}

export function CheckinStreakLine({ streak }: { streak: number }) {
  return (
    <Link
      href={CHECKIN_HREF}
      data-testid="home-fomo-checkin"
      className="mx-0 mb-3 flex items-center gap-2 rounded-[14px] border border-v3-sapphire/15 bg-white/85 px-3 py-2.5 font-ibm text-[13px] font-bold text-v3-navy shadow-[0_2px_8px_rgba(20,85,164,0.08)]"
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#FFE6D6] text-[#F57C00]"><FlameIcon /></span>
      <span className="min-w-0 flex-1">{streakLine(streak)}</span>
      <span aria-hidden className="text-base text-v3-sapphire">›</span>
    </Link>
  )
}

export default CheckinStreakLine
