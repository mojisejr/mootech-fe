// features/v2-home/components/PromoCarousel.tsx — แถบโปรโมชันในหน้าหลัก (ใต้การ์ดมานิเฟส) เอ็ม 2026-09-23.
// โปรฯ ที่ไม่ใช่เช็กอิน (คู่มือ/ซินแส/พระพิฆเนศ/คอร์สปฏิทิน). แสดง "เต็มรูป" ไม่ตัดขอบ (h-auto) + ปัดเลื่อนได้
// (transform translateX + touch handlers — เชื่อถือได้กว่า native scroll-snap ที่ปุ่มบังการปัด) + auto ~4.5 วิ.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/router'
import { openInExternalBrowser } from '@/lib/browser/open-external'

// แบนเนอร์แนวนอนชุดใหม่ 1430×500 (gafiw 2026-11-10, Drive 1ogN2kRin1_sLr_x-WaMHwRPArnFpCcbt)
const PROMOS: { key: string; src: string; href: string; alt: string }[] = [
  { key: 'calendar-course', src: '/images/v2/banner/calendar-course.webp', href: '/course/calendar', alt: 'คอร์สปฏิทิน เรียนฟรี วิธีอ่านปฏิทิน Mumate' },
  { key: 'book', src: '/images/v2/banner/book.webp', href: '/v2/service/one-book', alt: 'เรียน & ดูดวงจีน ได้ไฟล์คู่มือดวงส่วนตัว' },
  { key: 'sinsae', src: '/images/v2/banner/sinsae.webp', href: '/v2/service/sinsae', alt: 'ดูดวงกับซินแส ประสบการณ์ 20 ปี' },
  { key: 'checkin', src: '/images/v2/banner/checkin.webp', href: '/v2/qi/checkin', alt: 'เช็กอินทุกวัน รับ Qi ฟรี ครบ 7 วัน รับ Qi +30' },
  { key: 'ganesha', src: '/images/v2/banner/ganesha.webp', href: 'https://www.facebook.com/Mumate.co/posts/pfbid0VhDkDaXmN9DFEqgJC6sPe1DuPNYhooa26sMkDEGo75FiXU2iZ6mkbcU6JC4ZLSYQl', alt: 'องค์พ่อพระพิฆเนศ รุ่นแห่งความสุข & ความสำเร็จ' },
]

/** Where slide i sits, in slide widths, from the one on show: 0 = on show, 1 = next on the right, -1 = on the left.
 *  The slides form a RING, so the first is the right-hand neighbour of the last. As one long strip, going on from the
 *  last slide ran all the way back past every slide to the first, which read as a bug (owner, 2026-12-10).
 *  Needs 5 slides or more: with fewer, the slide crossing from one end of the ring to the other would be seen. */
export function slideOffset(i: number, at: number, n: number): number {
  const half = Math.floor(n / 2)
  return ((((i - at + half) % n) + n) % n) - half
}

// lead = สไลด์ที่เป็นคอมโพเนนต์ (มานิเฟส/ซินแส — gafiw 2026-11-09) วางก่อนรูปโปรฯ. สูงไม่เท่ากัน → กล่องสูงตามสไลด์ที่โชว์อยู่
export function PromoCarousel({ lead = [] }: { lead?: { key: string; node: ReactNode }[] } = {}) {
  const router = useRouter()
  const [idx, setIdx] = useState(0)
  const [glide, setGlide] = useState(true) // กระโดดข้ามหลายใบ (แตะจุด) = เปลี่ยนทันที ไม่เลื่อน
  const startX = useRef<number | null>(null)
  const moved = useRef(false) // กันปัดแล้วเผลอเปิดลิงก์ (ถือว่าเป็นปัดถ้าเลื่อนเกิน 10px)
  const paused = useRef(false)
  const n = lead.length + PROMOS.length
  const slideRefs = useRef<(HTMLElement | null)[]>([])
  const [h, setH] = useState<number | undefined>(undefined)
  useEffect(() => {
    const el = slideRefs.current[idx]
    if (!el) return
    const measure = () => setH(el.offsetHeight)
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [idx])

  const step = useCallback((d: number) => { setGlide(true); setIdx((i) => (i + d + n) % n) }, [n])
  // นับ 4.5 วิใหม่ทุกครั้งที่เปลี่ยนใบ: เดิมจับเวลาแยกจากการปัด ปัดเสร็จอาจโดนเลื่อนต่อทันทีอีกใบ
  useEffect(() => {
    if (n <= 1) return
    const t = setInterval(() => { if (!paused.current) step(1) }, 4500)
    return () => clearInterval(t)
  }, [n, idx, step])

  const go = (href: string) => {
    if (moved.current) return // เพิ่งปัด → ไม่ถือเป็นการกด
    if (/^https?:\/\//i.test(href)) { void openInExternalBrowser(href); return }
    void router.push(href)
  }

  const onTouchStart = (e: React.TouchEvent) => { startX.current = e.touches[0]?.clientX ?? null; moved.current = false; paused.current = true }
  const onTouchMove = (e: React.TouchEvent) => {
    if (startX.current == null) return
    if (Math.abs((e.touches[0]?.clientX ?? startX.current) - startX.current) > 10) moved.current = true
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = startX.current; startX.current = null; paused.current = false
    if (s == null) return
    const dx = (e.changedTouches[0]?.clientX ?? s) - s
    if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1)
  }
  // เลื่อนหน้าขึ้นลงโดยเริ่มนิ้วบนแบนเนอร์ → เบราว์เซอร์ยกเลิก touch (ไม่มี touchend) — ไม่ปลดก็หยุดเลื่อนเองถาวร
  const onTouchCancel = () => { startX.current = null; paused.current = false }
  const goTo = (i: number) => { setGlide(Math.abs(slideOffset(i, idx, n)) <= 1); setIdx(i) }
  const slide = (i: number) => {
    const at = slideOffset(i, idx, n)
    return {
      'data-slide': at,
      // visibility ไล่พร้อม transform: ใบที่กำลังออกเห็นจนพ้นจอ · ใบที่ย้ายปลายวงซ่อนตลอดทาง
      className: `w-full min-w-0 [grid-area:1/1] ${glide ? 'transition-[transform,visibility] duration-300 ease-out' : ''}`,
      style: { transform: `translateX(${at * 100}%)`, visibility: Math.abs(at) > 1 ? ('hidden' as const) : ('visible' as const) },
    }
  }

  if (n === 0) return null

  return (
    <section className="mb-6 mt-1" aria-label="โปรโมชัน" data-testid="promo-carousel">
      <div className="overflow-hidden rounded-[20px] shadow-sm transition-[height] duration-300 ease-out" style={{ height: h }} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchCancel}>
        <div className="grid grid-cols-1 items-start">
          {lead.map((l, i) => (
            // คอมโพเนนต์มีลิงก์/ปุ่มของตัวเอง → ห่อด้วย div (ห้ามปุ่มซ้อนปุ่ม); ปัดแล้วกันคลิกด้วย capture
            <div key={l.key} ref={(el) => { slideRefs.current[i] = el }} {...slide(i)} onClickCapture={(e) => { if (moved.current) { e.preventDefault(); e.stopPropagation() } }}>
              {l.node}
            </div>
          ))}
          {PROMOS.map((p, i) => (
            <button key={p.key} ref={(el) => { slideRefs.current[lead.length + i] = el }} type="button" onClick={() => go(p.href)} aria-label={p.alt} {...slide(lead.length + i)}>
              {/* เต็มรูป ไม่ตัดขอบ (h-auto ตามสัดส่วนจริง) */}
              <Image src={p.src} alt={p.alt} width={1430} height={500} sizes="(max-width:480px) 100vw, 448px" className="h-auto w-full" />
            </button>
          ))}
        </div>
      </div>
      {n > 1 && (
        <div className="mt-2 flex justify-center gap-1.5">
          {[...lead.map((l) => l.key), ...PROMOS.map((p) => p.key)].map((key, i) => (
            <button key={key} type="button" onClick={() => goTo(i)} aria-label={`โปรฯ ${i + 1}`}
              className={'h-2 rounded-full transition-all ' + (i === idx ? 'w-5 bg-v3-sapphire' : 'w-2 bg-v3-sapphire/30')} />
          ))}
        </div>
      )}
    </section>
  )
}
