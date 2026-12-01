// features/v2-home/components/QiChip.tsx — ชิปยอดชีข้างป้ายระดับบนหน้าหลัก (Home v3 รอบแรก · ประชุม 24 พ.ย. 2569 ข้อ 1)
// Figma "Home — UX v3": QI chip "90" อยู่แถวเดียวกับป้าย Plus/กระดิ่ง/avatar (QI ข้าง Plus) — ไม่เบียดชื่อผู้ใช้
// undefined (กำลังโหลด) = บล็อกเทา · null (อ่านกระเป๋าไม่ได้) = ไม่โชว์ ไม่โชว์ 0 ปลอม · number = ยอดจริง
//
// FOMO 11 (slice 3, Figma FOMO page note 11): while today's daily QI is unclaimed (`freeQi`), the chip wears a
// "+N ฟรี" badge and a tap opens the bubble "QI ฟรี +N รอคุณอยู่", which goes to the check-in screen. The claim
// itself stays on /v2/qi/checkin. The badge sits over the chip's corner, so the header row never reflows.
import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

import { track } from '@/lib/analytics/track'
import { CHECKIN_HREF, freeQiBadge, freeQiBubble } from '../fomo-qi'

export const QI_HREF = '/v2/qi'

// Figma Home v3 qi-chip (55755:931): white ground, a #EBE4D6 hairline, a warm shadow, a 22 px coin and the
// balance in bold 14 px #8A5A0C. It was the green earn fill with navy text until the header was matched to
// the design (owner, 2026-12-01).
const CHIP = 'flex h-8 flex-none items-center gap-1.5 rounded-full border border-[#EBE4D6] bg-white pl-[9px] pr-[11px] text-[14px] font-bold text-[#8A5A0C] shadow-[0_2px_8px_rgba(102,77,13,0.12)]'

function Coin() {
  return <Image src="/images/v2/qi/qi-coin.png" alt="" width={22} height={22} unoptimized />
}

export function QiChip({ qi, freeQi }: { qi?: number | null; freeQi?: number | null }) {
  if (qi === null) return null
  if (qi === undefined) {
    return <span aria-hidden data-testid="home-qi-skeleton" className="h-8 w-[68px] flex-none animate-pulse rounded-full bg-v3-border-card" />
  }
  if (freeQi && freeQi > 0) return <QiChipWithFree qi={qi} freeQi={freeQi} />
  return (
    <Link href={QI_HREF} data-testid="home-qi-chip" onClick={() => track('home_qi_chip_click', {})} className={CHIP}>
      <Coin />
      {qi.toLocaleString('th-TH')}
    </Link>
  )
}

function QiChipWithFree({ qi, freeQi }: { qi: number; freeQi: number }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <span ref={box} className="relative flex-none">
      <button
        type="button"
        data-testid="home-qi-chip"
        aria-expanded={open}
        aria-controls="home-qi-free-bubble"
        onClick={() => {
          if (!open) track('home_qi_chip_click', {})
          setOpen((v) => !v)
        }}
        className={CHIP}
      >
        <Coin />
        {qi.toLocaleString('th-TH')}
        <span className="sr-only">{`, ${freeQiBubble(freeQi)}`}</span>
      </button>
      <span
        aria-hidden
        data-testid="home-qi-free-badge"
        className="pointer-events-none absolute -right-2 -top-2 whitespace-nowrap rounded-full bg-v3-lime px-1.5 py-px text-[10px] font-black leading-4 text-v3-sapphire shadow-[0_1px_3px_rgba(0,0,0,0.18)]"
      >
        {freeQiBadge(freeQi)}
      </span>
      {open && (
        <Link
          id="home-qi-free-bubble"
          href={CHECKIN_HREF}
          data-testid="home-qi-free-bubble"
          className="absolute right-0 top-[calc(100%+8px)] z-30 flex items-center gap-1 whitespace-nowrap rounded-[12px] bg-v3-sapphire px-3 py-2 text-[13px] font-bold text-white shadow-[0_6px_18px_rgba(20,85,164,0.28)]"
        >
          <span aria-hidden className="absolute -top-1 right-5 size-2.5 rotate-45 bg-v3-sapphire" />
          {freeQiBubble(freeQi)}
          <span aria-hidden className="text-v3-lime">›</span>
        </Link>
      )}
    </span>
  )
}

export default QiChip
