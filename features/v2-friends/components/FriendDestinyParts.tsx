// features/v2-friends/components/FriendDestinyParts.tsx — the friend page in the ดวงฉัน layout (home v3 slice 36,
// Figma friends-02-detail 55726:2066: "ใช้เลย์เอาต์เดียวกับหน้าดวงฉัน" plus the match card). Presentational only: the
// screen passes what the server sent. Nothing here makes up a figure or a line — a part with no data is left out.
import Image from "next/image"
import Link from "next/link"
import { useEffect, useState } from "react"

import { DOMAIN_ICON, DOMAIN_ORDER, DOMAIN_TH, MASCOT_FALLBACK, gradeStyle } from "@/features/v2-destiny/destiny-parts"
import { friendInitial } from "../friends-model"
import { proseParts } from "../reading-text"

export type FriendSkillScores = { wealth: number | null; career: number | null; friends: number | null; learning: number | null }

/** โชว์รูปสำรองก่อนเสมอ แล้วสลับเมื่อรูปจริงโหลดสำเร็จ (เหมือนการ์ดมาสคอตของดวงฉัน) */
function MascotImage({ src, contain }: { src: string | null; contain: boolean }) {
  const [shown, setShown] = useState(MASCOT_FALLBACK)
  useEffect(() => {
    setShown(MASCOT_FALLBACK)
    if (!src) return
    let alive = true
    const img = new window.Image()
    img.onload = () => alive && setShown(src)
    img.src = src
    return () => {
      alive = false
    }
  }, [src])
  const small = contain && shown !== MASCOT_FALLBACK
  return (
    <Image src={shown} alt="ตัวละครประจำธาตุ" width={336} height={440} unoptimized data-testid="friend-hero-mascot"
      className={small ? "h-full w-full object-contain p-6" : "h-full w-full object-cover"} />
  )
}

/** "**ป้าย** เนื้อ" → ตัวหนาจริง (ไม่มี ** ดิบ) · เพื่อนในแอปได้ข้อความที่ server ตัดป้ายแล้ว */
export function Prose({ text }: { text: string }) {
  return <>{proseParts(text).map((p, i) => (p.bold ? <strong key={i} className="font-bold text-v3-navy">{p.text}</strong> : p.text))}</>
}

/** การ์ดน้ำเงินของดวงฉัน: ตัวละคร (+ ไอคอนธาตุรอบรูป) · รูปเพื่อน · ชื่อและธาตุ · คำโปรย · สกิล 4 ด้าน · children (การ์ดปลดล็อก) */
export function FriendHero({ friend, mascotSrc, mascotIsIcon, elementIcons, title, tagline, skills, testId, children }: {
  friend: { id: string; name: string; pictureUrl: string | null }
  mascotSrc: string | null
  /** true = รูปไอคอนธาตุเล็ก (วางกลางกรอบ) ไม่ใช่การ์ดตัวละครเต็มกรอบ */
  mascotIsIcon: boolean
  elementIcons: Array<{ key: string; src: string; label: string }>
  title: string
  tagline?: string | null
  skills?: FriendSkillScores | null
  testId: string
  children?: React.ReactNode
}) {
  const pic = (friend.pictureUrl ?? "").trim()
  return (
    <section className="relative z-0 flex flex-col items-center gap-6 overflow-hidden rounded-[22px] bg-v3-sapphire px-4 pb-6 pt-8 text-white" data-testid={testId}>
      <div className="flex w-full flex-col items-center">
        <div className="relative">
          <span className="block h-[220px] w-[168px] overflow-hidden rounded-[16px] bg-white/10">
            <MascotImage src={mascotSrc} contain={mascotIsIcon} />
          </span>
          {elementIcons.map((el, i) => {
            const slot = ELEMENT_SLOTS[i]
            return slot ? (
              <div key={el.key} className="absolute z-10" style={slot} data-testid={`friend-hero-element-${el.key}`}>
                <Image src={el.src} alt={el.label} width={44} height={44} unoptimized className="h-11 w-11 object-contain drop-shadow-[0_0_7px_rgba(255,255,255,0.75)]" />
              </div>
            ) : null
          })}
        </div>
        <span className="relative z-20 -mt-6 grid h-16 w-16 place-items-center overflow-hidden rounded-full border-2 border-v3-lime bg-v3-blush-tint text-[22px] font-bold text-v3-navy">
          {pic ? <Image src={pic} alt="" fill sizes="64px" style={{ objectFit: "cover" }} /> : <span>{friendInitial(friend)}</span>}
        </span>
      </div>
      <div className="w-full text-center">
        <p className="text-[16px] font-bold leading-6" data-testid="friend-hero-title">{title}</p>
        {tagline && <p className="mt-1 text-[12px] leading-[18px] text-white/90" data-testid="friend-hero-tagline">{tagline}</p>}
      </div>
      {skills && <SkillBars skills={skills} />}
      {children}
    </section>
  )
}

// ตำแหน่งไอคอนธาตุรอบรูป (ค่าเดียวกับการ์ดดวงฉัน)
const ELEMENT_SLOTS: Array<React.CSSProperties> = [
  { top: "2px", left: "-16px" },
  { top: "2px", right: "-16px" },
  { top: "88px", left: "-26px" },
  { top: "88px", right: "-26px" },
  { top: "168px", left: "-8px" },
  { top: "168px", right: "-8px" },
]

/** สกิล 4 ด้าน: แถบ % + เกรด · ⭐ จุดแข็ง ที่ด้านคะแนนสูงสุด · ด้านที่ engine ไม่ให้คะแนน = ไม่แสดง */
function SkillBars({ skills }: { skills: FriendSkillScores }) {
  const rows = DOMAIN_ORDER.flatMap((k) => {
    const v = skills[k as keyof FriendSkillScores]
    return typeof v === "number" ? [{ key: k, score: Math.round(v) }] : []
  })
  if (rows.length === 0) return null
  const topKey = rows.reduce((best, r) => (r.score > best.score ? r : best), rows[0]).key
  return (
    <div className="flex w-full max-w-[329px] flex-col gap-2" data-testid="friend-fortune-skills">
      {rows.map((d) => {
        const g = gradeStyle(d.score)
        return (
          <div key={d.key} className="flex items-center gap-3" data-testid={`friend-fortune-skill-${d.key}`}>
            <span className="grid h-14 w-14 flex-none place-items-center rounded-[14px] bg-[#eaf0fa] shadow-[inset_0_-2px_4px_rgba(20,85,164,0.08)]">
              <span className="grid h-8 w-8 place-items-center overflow-hidden">
                <Image src={DOMAIN_ICON[d.key]} alt="" width={32} height={32} unoptimized className="max-h-8 max-w-8 object-contain" />
              </span>
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="flex-1 text-[16px] font-semibold leading-5">{DOMAIN_TH[d.key]}</span>
                {d.key === topKey && (
                  <span className="rounded-full px-2 py-[3px] text-[14px] font-semibold text-white" style={{ backgroundColor: g.color }}>⭐ จุดแข็ง</span>
                )}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="h-[10px] flex-1 overflow-hidden rounded-full bg-[#eaecef]">
                  <div className="h-full rounded-full" style={{ width: `${d.score}%`, backgroundColor: g.color }} />
                </div>
                <span className="text-[14px]" style={{ color: g.color }}>{d.score}%</span>
                <span className="grid h-6 min-w-[40px] place-items-center rounded-full px-2 text-[14px] font-bold" style={{ backgroundColor: g.color, color: g.badgeText }}>{g.grade}</span>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function SectionHeader({ title, open, onToggle }: { title: string; open: boolean; onToggle: () => void }) {
  return (
    <>
      <div className="flex w-full items-center gap-2">
        <h2 className="flex-1 text-[18px] font-bold leading-6 text-v3-navy">{title}</h2>
        <button type="button" onClick={onToggle} aria-expanded={open} aria-label="ย่อ/ขยาย" className="text-v3-text-muted">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden style={{ transform: open ? undefined : "rotate(180deg)" }}>
            <path d="m5 12 5-5 5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <div className="h-px w-full bg-[#f0e6dd]" />
    </>
  )
}

const BOX = "rounded-[20px] bg-[#ecf0fd] p-[18px]"
const BODY = "mt-2 whitespace-pre-line text-[14px] leading-[21px] text-[#888]"

/** "ทำนายพื้นฐาน" ของดวงฉัน: นิสัย · บุคลิก · ความรัก · การเรียน/การทำงาน · อาชีพเด่น · ข้อควรระวัง (ส่วนที่ไม่มีข้อมูล = ไม่แสดง) */
export function FriendPredictionCard({ prediction, occupations, cautions }: {
  prediction: { personality?: string | null; habit?: string | null; love?: string | null; work?: string | null } | null | undefined
  occupations: string[]
  cautions: string[]
}) {
  const [open, setOpen] = useState(true)
  const p = prediction ?? {}
  return (
    <section className="rounded-[20px] bg-white p-5 v3-shadow-card" data-testid="friend-fortune-prediction">
      <SectionHeader title="ทำนายพื้นฐาน" open={open} onToggle={() => setOpen((v) => !v)} />
      {open && (
        <div className="mt-4 flex flex-col gap-4">
          {(p.personality || p.habit) && (
            <div className={BOX}>
              <p className="text-[18px] font-bold leading-6 text-v3-navy">นิสัย · บุคลิก</p>
              {p.personality && <div data-testid="friend-fortune-personality"><p className="mt-3 text-[15px] font-bold leading-5 text-v3-navy">บุคลิก</p><p className={BODY}><Prose text={p.personality} /></p></div>}
              {p.habit && <div data-testid="friend-fortune-habit"><p className="mt-3 text-[15px] font-bold leading-5 text-v3-navy">นิสัย</p><p className={BODY}><Prose text={p.habit} /></p></div>}
            </div>
          )}
          {p.love && <div className={BOX} data-testid="friend-fortune-love"><p className="text-[18px] font-bold leading-6 text-v3-navy">ความรัก</p><p className={BODY}><Prose text={p.love} /></p></div>}
          {p.work && <div className={BOX} data-testid="friend-fortune-work"><p className="text-[18px] font-bold leading-6 text-v3-navy">การเรียน/การทำงาน</p><p className={BODY}><Prose text={p.work} /></p></div>}
          {occupations.length > 0 && (
            <div className={BOX} data-testid="friend-fortune-occupations">
              <p className="text-[16px] font-bold leading-6 text-v3-navy">อาชีพเด่น</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {occupations.map((o) => <span key={o} className="rounded-full bg-[#66bb6a] px-[11px] py-[7px] text-[12px] leading-[18px] text-white">{o}</span>)}
              </div>
            </div>
          )}
          {cautions.length > 0 && (
            <div className="rounded-[20px] bg-[#fbecec] p-[18px]" data-testid="friend-fortune-cautions">
              <p className="text-[16px] font-bold leading-6 text-v3-navy">ข้อควรระวัง</p>
              <ul className="mt-3 flex flex-col gap-2">
                {cautions.map((c) => <li key={c} className="flex gap-2 text-[12px] leading-[18px] text-[#a83238]"><span>·</span><span className="flex-1">{c}</span></li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

/** design C: ก่อนเปิดดู บอกว่าดวงเต็มมีอะไร — แทนที่ "ทำนายพื้นฐาน" (ไม่มีเนื้อดวงจริงบนเครื่องจนกว่าจะเปิด) */
export function UnlockList({ first }: { first: string }) {
  const items = ["สกิล 4 ด้าน: เรียกทรัพย์ ตัวท็อป อินฟลู เรียนรู้ พร้อมเกรด", "บุคลิก นิสัย ความรัก การทำงาน", "อาชีพเด่น และข้อควรระวัง"]
  return (
    <section className="rounded-[20px] bg-white p-5 v3-shadow-card" data-testid="friend-fortune-unlock-list">
      <h2 className="text-[18px] font-bold leading-6 text-v3-navy">ในดวงเต็มของ{first}มีอะไร</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {items.map((t) => (
          <li key={t} className="flex items-start gap-2 text-[14px] leading-[21px] text-v3-text-body">
            <span aria-hidden className="mt-[3px] grid size-4 flex-none place-items-center rounded-full bg-v3-sapphire text-[10px] font-bold text-v3-lime">✓</span>
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Figma: "ความเข้ากันกับคุณ" ตัวเลขใหญ่ + แถบ — จากผลดวงคู่ความรักล่าสุดที่เคยดู (ไม่มีผล = ไม่แสดง ไม่เดา) */
export function MatchCard({ percent, ink }: { percent: number; ink: string }) {
  const p = Math.max(0, Math.min(100, Math.round(percent)))
  return (
    <section className="rounded-[20px] bg-[#eaf5ec] p-5" data-testid="friend-pair-match">
      <div className="flex items-center justify-between">
        <p className="text-[16px] font-bold text-v3-navy">ความเข้ากันกับคุณ</p>
        <span className="text-[28px] font-black leading-8" style={{ color: ink }} data-testid="friend-pair-match-percent">{p}%</span>
      </div>
      <div className="mt-3 h-[10px] w-full overflow-hidden rounded-full bg-white">
        <div className="h-full rounded-full" style={{ width: `${p}%`, backgroundColor: ink }} />
      </div>
    </section>
  )
}

/** Figma: การ์ดไลม์ "ดูดวงคู่กับคุณ<ชื่อ>" ความรัก · การงาน — เปิดหน้าดวงสมพงศ์ที่มีเพื่อนคนนี้ใส่ไว้แล้ว (ใช้สิทธิ์ของหน้านั้น) */
export function PairCard({ friendId, first }: { friendId: string; first: string }) {
  const q = `?friend=${encodeURIComponent(friendId)}`
  const tiles = [
    { key: "love", href: `/v2/service/compatibility/love${q}`, img: "/images/v2/home/favourites/love.webp", label: "ดวงคู่ความรัก", sub: "ชอบกันได้ไหม ต้องระวังอะไร" },
    { key: "work", href: `/v2/service/compatibility/colleague${q}`, img: "/images/v2/home/favourites/colleague.webp", label: "ดวงคู่การงาน", sub: "ร่วมงานกันแล้วรุ่งหรือชนกัน" },
  ]
  return (
    <section className="rounded-[20px] bg-[#e2fd00] p-4" data-testid="friend-pair-actions">
      <p className="mb-3 text-[16px] font-bold text-v3-navy">ดูดวงคู่กับคุณ{first}</p>
      <div className="grid grid-cols-2 gap-3">
        {tiles.map((t) => (
          <Link key={t.key} href={t.href} data-testid={`friend-pair-${t.key}`} className="flex flex-col items-center gap-2 rounded-[16px] bg-white p-3 text-center">
            <Image src={t.img} alt="" width={56} height={56} unoptimized className="h-14 w-14 object-contain" />
            <span className="text-[14px] font-bold leading-5 text-v3-navy">{t.label}</span>
            <span className="text-[11px] leading-4 text-v3-text-body">{t.sub}</span>
          </Link>
        ))}
      </div>
    </section>
  )
}
