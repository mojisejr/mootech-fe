// features/v2-home/components/ShortcutBar.tsx — กล่อง "ฟีเจอร์โปรดของฉัน" บนหน้าหลัก (Home v3 · ประชุม 24 พ.ย. 2569 ข้อ 1)
// Figma "Mumate app V3": favorites 3 สถานะ 55755:6596 + Flow ปักฟีเจอร์โปรด 6 ขั้น 55755:5168
//   ขั้น 1 ช่องว่าง 4 ช่อง ป้าย "ใหม่" + 0/4 · ขั้น 2–3 ชีตเลือก "+ ปัก" / "ปักแล้ว" นับ n/4 ปุ่มเสร็จกดได้เมื่อมีการเปลี่ยน
//   ขั้น 4 กดเสร็จ → ชีตปิด ไอคอนขึ้นทันที + toast · ขั้น 5 ครบ 4 แถวที่เหลือจาง กดไม่ได้ · ขั้น 6 เต็มแถว มี "แก้ไข"
// ลากเรียง (เจ้าของ 2026-11-29): กดค้างที่ไอคอน → ไอคอนลอย + overlay → ลากแล้วตัวอื่นเลื่อนหลบ → ปล่อย = วางช่องนั้น
//   แตะสั้น ๆ ยังเปิดหน้าฟีเจอร์ตามเดิม
//
// 🔴 บล็อกเทาก่อนอ่าน storage: V2HomeScreen ถูก render ฝั่ง server ด้วย (HomeSkeleton) — ถ้าอ่าน localStorage ตั้งแต่
//    เฟรมแรกจะไม่ตรงกับ SSR (hydration mismatch) จึงวาดบล็อกเทาขนาดเท่าช่องจริงก่อน แล้วเติมของจริงหลัง mount
import Link from 'next/link'
import { Reorder, useDragControls } from 'framer-motion'
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'

import { loadAccountFavourites, pickFavourites, saveAccountFavourites } from '../favourites-sync'
import { track } from '@/lib/analytics/track'
import { OverlayPortal } from '@/features/v2-profile/components/kit'
import {
  FAVOURITE_CATALOG,
  FAVOURITE_EVENT,
  FAVOURITE_KEY,
  FAVOURITE_SLOTS,
  favouriteByKey,
  parseFavourites,
  sameFavourites,
  togglePin,
  type Favourite,
} from '../shortcuts'
import { freeTodayBadge } from '../fomo-free'

/** กดค้างนานเท่านี้ (ms) ถึงจะยกไอคอนขึ้นลาก */
export const LONG_PRESS_MS = 450
/** ขยับนิ้วเกินนี้ (px) ก่อนครบเวลา = ผู้ใช้กำลังเลื่อนหน้า ไม่ใช่กดค้าง */
const PRESS_SLOP = 8
const TOAST_MS = 2500

function saveLocal(keys: readonly string[]) {
  try {
    window.localStorage.setItem(FAVOURITE_KEY, JSON.stringify(keys))
  } catch {
    /* storage เสีย/โหมดส่วนตัว → ใช้ได้เฉพาะรอบนี้ */
  }
  window.dispatchEvent(new Event(FAVOURITE_EVENT))
}

/** slice 14: every change goes to the device and to the account (best effort) */
function save(keys: readonly string[]) {
  saveLocal(keys)
  void saveAccountFavourites(keys)
}

function Icon({ fav, box }: { fav: Favourite; box: 'tile' | 'row' }) {
  const outer = box === 'tile' ? 'size-16 rounded-[20px]' : 'size-[46px] rounded-[14px]'
  const inner = box === 'tile' ? 'size-[46px]' : 'size-[34px]'
  return (
    <span aria-hidden className={`grid flex-none place-items-center overflow-hidden ${outer}`} style={{ backgroundColor: fav.tint }}>
      {'src' in fav.icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={fav.icon.src} alt="" draggable={false} className={`${inner} pointer-events-none select-none object-contain`} />
      ) : (
        <span className={box === 'tile' ? 'text-[28px] leading-none' : 'text-[22px] leading-none'}>{fav.icon.emoji}</span>
      )}
    </span>
  )
}

/** ไอคอนหนึ่งช่องที่ลากได้: แตะ = เปิดหน้า · กดค้าง = ยกขึ้นลาก */
function FavTile({ fav, index, lifted, free, onLift, onDrop }: {
  fav: Favourite
  index: number
  lifted: boolean
  /** FOMO 12 (slice 4): today's free use is still there for this feature */
  free?: boolean
  onLift: (key: string) => void
  onDrop: () => void
}) {
  const controls = useDragControls()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const liftedByPress = useRef(false)

  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    start.current = null
  }
  useEffect(() => clear, [])

  const onPointerDown = (e: ReactPointerEvent<HTMLLIElement>) => {
    liftedByPress.current = false
    start.current = { x: e.clientX, y: e.clientY }
    const ev = e.nativeEvent
    timer.current = setTimeout(() => {
      timer.current = null
      liftedByPress.current = true
      onLift(fav.key)
      try { navigator.vibrate?.(10) } catch { /* ไม่มีระบบสั่น */ }
      try { controls.start(ev) } catch { /* ยกขึ้นแล้ว ลากไม่ได้ (เช่นนิ้วหลุดก่อนครบเวลา) → วางคืนตอนปล่อยนิ้ว */ }
    }, LONG_PRESS_MS)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLLIElement>) => {
    if (!start.current || !timer.current) return
    if (Math.abs(e.clientX - start.current.x) > PRESS_SLOP || Math.abs(e.clientY - start.current.y) > PRESS_SLOP) clear()
  }

  return (
    <Reorder.Item
      as="li"
      value={fav.key}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={clear}
      onPointerCancel={clear}
      onContextMenu={(e: ReactMouseEvent) => e.preventDefault()}
      data-testid={`home-fav-${index}`}
      className={`relative flex w-16 touch-pan-y select-none flex-col items-center gap-1.5 [-webkit-touch-callout:none] ${lifted ? 'z-[3]' : ''}`}
      animate={{ scale: lifted ? 1.12 : 1 }}
      transition={{ type: 'spring', stiffness: 500, damping: 32 }}
    >
      <Link
        href={fav.href}
        data-testid={`home-fav-link-${index}`}
        draggable={false}
        onClick={(e) => {
          // กดค้างจนยกขึ้นแล้ว → ปล่อยนิ้วต้องไม่ถือเป็นการแตะเปิดหน้า
          if (liftedByPress.current) {
            e.preventDefault()
            liftedByPress.current = false
            return
          }
          track('home_shortcut_open', { slot: String(index), target: fav.key })
        }}
        className="flex flex-col items-center gap-1.5"
      >
        <span className={`relative block rounded-[20px] transition-shadow ${lifted ? 'shadow-[0_10px_24px_rgba(11,48,91,0.35)]' : ''}`}>
          <Icon fav={fav} box="tile" />
          {free && (
            <span
              data-testid={`home-fav-free-${index}`}
              className="pointer-events-none absolute -right-2 -top-1.5 whitespace-nowrap rounded-full bg-[#E88C15] px-1.5 py-px text-[10px] font-bold leading-4 text-white shadow-[0_1px_3px_rgba(0,0,0,0.18)]"
            >
              {freeTodayBadge}
            </span>
          )}
        </span>
        <span className="w-[84px] truncate text-center text-[12px] font-medium leading-4 text-[#16202D]">{fav.short}</span>
      </Link>
    </Reorder.Item>
  )
}

/** freeKeys (slice 4, FOMO 12): favourites whose free use is still there today; see features/v2-home/fomo-free.ts */
export function ShortcutBar({ freeKeys }: { freeKeys?: readonly string[] } = {}) {
  const [keys, setKeys] = useState<string[] | null>(null) // null = ยังไม่อ่าน storage → บล็อกเทา
  const [sheet, setSheet] = useState(false)
  const [lifted, setLifted] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const before = useRef<string[]>([])
  const liftedRef = useRef<string | null>(null)
  const touched = useRef(false) // slice 14: a change made here before the account answered keeps it

  useEffect(() => {
    let raw: string | null = null
    try {
      raw = window.localStorage.getItem(FAVOURITE_KEY)
    } catch {
      raw = null
    }
    const local = parseFavourites(raw)
    setKeys(local)
    // slice 14: then the account. It wins once it answers, unless the member already changed something here.
    let alive = true
    void loadAccountFavourites().then((server) => {
      if (!alive || touched.current) return
      const pick = pickFavourites(local, server)
      if (pick.moveUp) void saveAccountFavourites(local)
      if (!sameFavourites(pick.keys, local)) {
        setKeys(pick.keys)
        saveLocal(pick.keys)
      }
    })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(t)
  }, [toast])

  // ยกขึ้นแล้วปล่อยนิ้วโดยไม่ได้ลาก (framer ไม่ยิง onDragEnd) → ต้องวางคืนเองเสมอ
  useEffect(() => {
    if (!lifted) return
    const up = () => drop()
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  })

  const lift = (key: string) => {
    touched.current = true
    before.current = keys ?? []
    liftedRef.current = key
    setLifted(key)
  }
  // onDragEnd และ pointerup ของ window อาจมาทั้งคู่ → วางครั้งเดียว (ref กันซ้ำ)
  const drop = () => {
    const key = liftedRef.current
    liftedRef.current = null
    setLifted(null)
    if (!key || !keys) return
    if (!sameFavourites(before.current, keys)) {
      save(keys)
      track('home_shortcut_set', { slot: String(keys.indexOf(key)), target: key })
    }
  }

  const done = (next: string[]) => {
    touched.current = true
    const prev = keys ?? []
    setKeys(next)
    save(next)
    next.forEach((k, i) => { if (!prev.includes(k)) track('home_shortcut_set', { slot: String(i), target: k }) })
    setSheet(false)
    setToast(next.length > 0 ? `ปักไว้หน้าแรกแล้ว ${next.length} อย่าง` : 'เอาฟีเจอร์โปรดออกหมดแล้ว')
  }

  const count = keys?.length ?? 0
  const favs = (keys ?? []).map((k) => favouriteByKey(k)).filter((f): f is Favourite => f !== null)

  return (
    <>
    {/* overlay ตอนยกไอคอน — พี่น้องกับกล่อง ในคอลัมน์เดียวกัน: ทับการ์ดอื่น (z 1) แต่อยู่ใต้กล่องนี้ (z 2) */}
    {lifted && <div aria-hidden data-testid="home-fav-overlay" className="pointer-events-none fixed inset-0 z-[1] bg-[rgba(11,48,91,0.45)]" />}
    <section
      className={`relative mb-6 mt-2 flex flex-col gap-3.5 rounded-[24px] bg-[#C9DBF3] p-[18px] font-ibm ${lifted ? 'z-[2]' : ''}`}
      data-testid="home-favourites"
    >

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-[16px] font-bold leading-6 text-[#16202D]">ฟีเจอร์โปรดของฉัน</h2>
          {keys !== null && count === 0 && (
            <span data-testid="home-fav-new" className="rounded-full bg-v3-lime px-[9px] py-[3px] text-[11px] font-bold leading-4 text-[#16202D]">ใหม่</span>
          )}
        </div>
        {keys === null ? null : count === 0 ? (
          <span data-testid="home-fav-count" className="text-[13px] font-bold text-v3-sapphire">0/{FAVOURITE_SLOTS}</span>
        ) : (
          <button type="button" data-testid="home-fav-edit" onClick={() => setSheet(true)} className="text-[13px] font-bold text-v3-sapphire">แก้ไข</button>
        )}
      </div>

      {keys === null ? (
        <div className="flex justify-between">
          {Array.from({ length: FAVOURITE_SLOTS }, (_, i) => (
            <div key={i} aria-hidden className="flex w-16 flex-col items-center gap-1.5" data-testid={`home-fav-skeleton-${i}`}>
              <span className="size-16 animate-pulse rounded-[20px] bg-white/60" />
              <span className="h-3 w-10 animate-pulse rounded bg-white/60" />
            </div>
          ))}
        </div>
      ) : (
        <Reorder.Group as="ul" axis="x" values={keys} onReorder={setKeys} className="flex justify-between" data-testid="home-fav-row">
          {favs.map((f, i) => (
            <FavTile key={f.key} fav={f} index={i} lifted={lifted === f.key} free={!!freeKeys?.includes(f.key)} onLift={lift} onDrop={drop} />
          ))}
          {Array.from({ length: FAVOURITE_SLOTS - favs.length }, (_, i) => (
            <li key={`empty-${i}`} className="flex w-16 flex-col items-center gap-1.5">
              <button
                type="button"
                data-testid={`home-fav-add-${favs.length + i}`}
                onClick={() => setSheet(true)}
                aria-label="เพิ่มฟีเจอร์โปรด"
                className="grid size-16 place-items-center rounded-[20px] border-[1.5px] border-dashed border-[#BECAD8] bg-[#F8FAFC] text-[24px] font-medium leading-none text-v3-sapphire"
              >
                +
              </button>
              <span className="text-[12px] font-medium leading-4 text-[#7E8A97]">เพิ่ม</span>
            </li>
          ))}
        </Reorder.Group>
      )}

      {keys !== null && count === 0 && (
        <p className="text-center text-[12px] leading-5 text-[#7E8A97]">แตะ + เพื่อปักฟีเจอร์ที่ใช้บ่อยไว้หน้าแรก ใส่ได้ {FAVOURITE_SLOTS} อย่าง</p>
      )}

      {sheet && keys !== null && <PinSheet initial={keys} onDone={done} onClose={() => setSheet(false)} />}

      {toast && (
        <OverlayPortal>
          <div role="status" data-testid="home-fav-toast"
            className="pointer-events-none fixed inset-x-0 bottom-[104px] z-[60] mx-auto flex w-fit items-center gap-2 rounded-full bg-[#16202D] px-4 py-2.5 font-ibm text-[13px] font-medium text-white shadow-lg">
            <span aria-hidden className="font-bold text-v3-lime">✓</span>
            {toast}
          </div>
        </OverlayPortal>
      )}
    </section>
    </>
  )
}

/** ชีตเลือกฟีเจอร์โปรด (ขั้น 2–3–5) — ร่างในชีตก่อน กด "เสร็จ" ค่อยบันทึก · แตะพื้นหลัง = ยกเลิก */
export function PinSheet({ initial, onDone, onClose }: {
  initial: readonly string[]
  onDone: (keys: string[]) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<string[]>([...initial])
  const full = draft.length >= FAVOURITE_SLOTS
  const changed = !sameFavourites(draft, initial)
  const design = FAVOURITE_CATALOG.filter((f) => f.design)
  const others = FAVOURITE_CATALOG.filter((f) => !f.design)

  const row = (f: Favourite) => {
    const pinned = draft.includes(f.key)
    const locked = full && !pinned
    return (
      <li key={f.key} className={`flex items-center gap-3 border-b border-[#F0F2F5] py-2.5 last:border-b-0 ${locked ? 'opacity-35' : ''}`}>
        <Icon fav={f} box="row" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15px] font-medium text-[#16202D]">{f.label}</span>
          <span className="truncate text-[12px] text-[#7E8A97]">{f.sub}</span>
        </span>
        <button
          type="button"
          data-testid={`home-fav-pin-${f.key}`}
          aria-pressed={pinned}
          disabled={locked}
          onClick={() => setDraft((d) => togglePin(d, f.key))}
          className={pinned
            ? 'flex-none rounded-full bg-v3-sapphire px-3.5 py-[7px] text-[12px] font-bold text-v3-lime'
            : 'flex-none rounded-full border border-[#C8D2DE] px-3.5 py-[7px] text-[12px] font-bold text-v3-sapphire'}
        >
          {pinned ? 'ปักแล้ว' : '+ ปัก'}
        </button>
      </li>
    )
  }

  return (
    <OverlayPortal>
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(11,48,91,0.5)]" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="เลือกฟีเจอร์โปรด"
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[88vh] w-full max-w-md flex-col gap-3 rounded-t-[28px] bg-white px-[18px] pb-[max(22px,env(safe-area-inset-bottom))] pt-3.5 font-ibm"
        >
          <div aria-hidden className="mx-auto h-1 w-11 flex-none rounded-sm bg-[#D6DADE]" />
          <div className="flex flex-none items-center justify-between">
            <h2 className="text-[18px] font-bold text-[#16202D]">เลือกฟีเจอร์โปรด</h2>
            <span data-testid="home-fav-sheet-count" className="rounded-full bg-[#EAF3FF] px-3 py-[5px] text-[12px] font-bold text-v3-sapphire">
              เลือกแล้ว {draft.length}/{FAVOURITE_SLOTS}
            </span>
          </div>
          {full ? (
            <p data-testid="home-fav-full" className="flex-none text-[13px] text-[#C47814]">ครบ {FAVOURITE_SLOTS} อย่างแล้ว ถ้าจะปักเพิ่ม ให้เอาออกก่อน 1 อย่าง</p>
          ) : (
            <p className="flex-none text-[13px] text-[#7E8A97]">ปักได้ {FAVOURITE_SLOTS} อย่าง จะไปแสดงที่หน้าแรก กดค้างที่ไอคอนบนหน้าแรกเพื่อสลับที่</p>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="home-fav-list">
            <ul>{design.map(row)}</ul>
            <p className="mt-3 text-[12px] font-bold text-[#7E8A97]">ทางลัดอื่น ๆ</p>
            <ul>{others.map(row)}</ul>
          </div>
          <button
            type="button"
            data-testid="home-fav-done"
            disabled={!changed}
            onClick={() => onDone(draft)}
            className="w-full flex-none rounded-full bg-v3-sapphire py-[15px] text-[16px] font-bold text-v3-lime disabled:bg-[#E5E7EB] disabled:text-[#9AA3AD]"
          >
            เสร็จ
          </button>
        </div>
      </div>
    </OverlayPortal>
  )
}

export default ShortcutBar
