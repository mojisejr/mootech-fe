// features/v2-home/components/HomeFortuneCard.tsx — home's "ดวงวันนี้" card as designed (Home v3 slice 2).
// Figma "Mumate app V3" Home v3 55755:915 → daily-card 55755:948 (header 55755:949 · body 55755:988).
//
// Home-only on purpose. The shared <DailyFortuneCard/> stays exactly as it is for ปฏิทินดวง (its calendar
// variant); home stops using it, so nothing this file does can move a pixel on the calendar.
//
// What is in this slice and what is not:
//   • header line + เปิดปฏิทินของฉัน, the grade box with its percent and bar, the glass panel with
//     เหมาะกับวันนี้ / ควรเลี่ยง, the two colour rows, and ดูดวงฉันแบบเต็ม across the full row.
//   • NOT แชร์ให้เพื่อน (no share image or friend landing yet — owner, 2026-11-30: the card shows no
//     button that does nothing).
//   • Slice 5 adds the seven-day strip (55755:958). With a strip, the header reads month-only as designed,
//     because the strip carries the day numbers; without one (no birth profile yet) it keeps the full date.
//   • Changing day (owner, 2026-11-30): the selected-day box slides to the tapped day (shared layoutId),
//     and the body slides left for a later day and right for an earlier one, with a fade, about 0.2 s.
//     While the new day loads, the old body stays in place, dimmed, so the frame keeps its height.
//     Reduced motion: the body only fades and the box moves without sliding.
//   • Slice 25 (owner, design D, 2026-12-07): the card fits the first screen. Home passes no strip any more; the
//     grade box is 60 px (was 88), the headline follows the screen width (16–19 px), and below 400 px the card
//     uses tighter spacing and keeps both buttons on one line. 400 px and up keeps the spacing it had.
import React from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { GRADE_STEP_COLOR, TIER_INK, gradeStep, gradeTier } from '@/lib/v2/grade-scale'
import type { ColorChip } from '../fortune-colors'
import type { WeekDay } from '../fortune-week'

export type HomeFortuneCardProps = {
  grade: string
  percent: number
  verdict: 'good' | 'neutral' | 'caution'
  headline: string
  /** "30 พฤศจิกายน 2569" — already formatted; '' hides it */
  dateLine: string
  /** ISO day of the fortune, for ดูดวงฉันแบบเต็ม → /v2/calendar/<date>; '' → the calendar's month view */
  date: string
  suitable: string
  avoid: string
  /** undefined = still loading (a placeholder keeps the row's height); [] = none */
  dayColors: ColorChip[] | undefined
  chartColors: ColorChip[]
  /** slice 5 — the seven-day strip. days undefined = still loading (seven placeholders keep its height). */
  strip?: { days: WeekDay[] | undefined; selected: string; onSelect: (date: string) => void; error?: string }
  /** "พฤศจิกายน 2569" — the header with a strip */
  monthLine?: string
  /** the day the body shows; changing it plays the slide */
  bodyKey?: string
  /** 1 = the new day is later (slides in from the right), -1 = earlier */
  direction?: 1 | -1
  /** a tapped day is loading: the shown body dims under a spinner */
  bodyLoading?: boolean
  /** which day the card speaks of: 'วันนี้' (default) or 'วันที่ 3' for another day. The header (ดวง…) and the
   *  body's เหมาะกับ… and สีมงคล… labels all follow it, so another day is never called วันนี้ (owner, slice 5). */
  dayWord?: string
  /** slice 6 — แชร์ให้เพื่อน; absent = no button (ดูดวงฉันแบบเต็ม spans the row) */
  onShare?: () => void
  /** a share is in flight */
  shareBusy?: boolean
  /** the line under the buttons after a share (QI credited, link copied, failed) */
  shareNote?: string
  /** slice 10 — FOMO 02, "วันนี้มี N คนเปิดดวงแล้ว" (features/v2-home/fomo-opens.ts); absent = no line */
  opensLine?: string | null
  /** slice 11 — FOMO 03, friends who allow it and opened today; replaces 02's line in the same place */
  friendsOpened?: { faces: Array<{ name: string; pictureUrl: string }>; name: string; before: string; count: number | null; after: string } | null
}

// A grade the wire has not sent yet ('' — see pages/api/home-fortune.ts) must not fall to grade-scale's
// "unknown → D-" red. The verdict still knows good/neutral/caution, so it picks the box colour instead.
const VERDICT_FILL: Record<HomeFortuneCardProps['verdict'], string> = { good: '#66BB6A', neutral: '#CDDC39', caution: '#F57C00' }

export function gradeFill(grade: string, verdict: HomeFortuneCardProps['verdict']): { fill: string; ink: string } {
  if (!grade.trim()) return { fill: VERDICT_FILL[verdict], ink: verdict === 'neutral' ? '#374151' : '#FFFFFF' }
  return { fill: GRADE_STEP_COLOR[gradeStep(grade)].ink, ink: TIER_INK[gradeTier(grade)] }
}

/** "a / b / c" (the engine's separator) → "a · b · c" as the design writes it; empty → "—". PURE */
export function facetLine(text: string): string {
  const parts = (text ?? '').split(/\s*\/\s*/).map((s) => s.trim()).filter(Boolean)
  return parts.length ? parts.join(' · ') : '—'
}

function ShareIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v12" /><path d="m7.5 7.5 4.5-4.5 4.5 4.5" /><path d="M5 12.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6.5" />
    </svg>
  )
}
function CheckIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
}
function XIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M7 7l10 10M17 7 7 17" /></svg>
}
function ArrowIcon() {
  return <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 5 7 7-7 7" /></svg>
}

function FacetLine({ label, text, tone, icon, testId }: { label: string; text: string; tone: string; icon: 'check' | 'x'; testId: string }) {
  return (
    <div className="flex w-full flex-col gap-[2px]" data-testid={testId}>
      <div className="flex items-center gap-[7px]">
        <span className="flex items-center justify-center rounded-full bg-white/10 p-1" style={{ color: tone }}>
          {icon === 'check' ? <CheckIcon /> : <XIcon />}
        </span>
        <p className="text-[13px] font-bold" style={{ color: tone }}>{label}</p>
      </div>
      <p className="text-[13px] leading-[1.58] text-white">{facetLine(text)}</p>
    </div>
  )
}

function Chip({ chip }: { chip: ColorChip }) {
  return (
    <span className="flex items-center gap-[7px] py-[2px] pr-1" data-testid="home-fortune-color">
      <span
        aria-hidden
        className="size-[18px] shrink-0 rounded-full"
        style={{ backgroundColor: chip.hex, boxShadow: `inset 0 0 0 1.5px ${chip.border ?? 'rgba(255,255,255,0.85)'}` }}
      />
      <span className="whitespace-nowrap text-[13px] font-medium text-white">{chip.name}</span>
    </span>
  )
}

function ColorGroup({ label, chips, loading, testId }: { label: string; chips: ColorChip[]; loading?: boolean; testId: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid={testId}>
      <p className="whitespace-nowrap text-[12px] font-bold text-[#FFE082]">{label}</p>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1 max-[399px]:gap-y-0.5">
        {loading
          ? <span className="h-[22px] w-16 animate-pulse rounded-full bg-white/15 motion-reduce:animate-none" aria-hidden />
          : chips.map((c) => <Chip key={c.name} chip={c} />)}
      </div>
    </div>
  )
}

function dotFill(day: WeekDay): { bg: string; ink: string } {
  if (!day.grade) return { bg: 'rgba(255,255,255,0.15)', ink: 'rgba(255,255,255,0.75)' }
  return { bg: GRADE_STEP_COLOR[gradeStep(day.grade)].ink, ink: TIER_INK[gradeTier(day.grade)] }
}

function WeekStrip({ strip, reduce }: { strip: NonNullable<HomeFortuneCardProps['strip']>; reduce: boolean }) {
  return (
    <div className="mt-4 bg-[rgba(33,33,33,0.2)] p-4" data-testid="home-week">
      <div className="flex items-center" role="tablist" aria-label="เลือกวัน">
        {strip.days === undefined
          ? Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1 py-1.5" data-testid="home-week-skeleton" aria-hidden>
                <span className="h-[15px] w-4 rounded bg-white/15" />
                <span className="size-7 animate-pulse rounded-full bg-white/15 motion-reduce:animate-none" />
              </div>
            ))
          : strip.days.map((d, i) => {
              const on = d.date === strip.selected
              const { bg, ink } = dotFill(d)
              return (
                <button
                  key={d.date}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-label={`${d.weekday} ${d.dayOfMonth}${d.grade ? ` เกรด ${d.grade}` : ''}`}
                  data-testid={`home-week-day-${i}`}
                  onClick={() => strip.onSelect(d.date)}
                  className="relative flex min-w-0 flex-1 flex-col items-center gap-1 py-1.5"
                >
                  {on && (
                    <motion.span
                      layoutId="home-week-selected"
                      className="absolute inset-0 rounded-[8px] bg-white/20"
                      transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 38 }}
                      aria-hidden
                    />
                  )}
                  <span className={`relative text-[11px] font-bold ${on ? 'text-white' : 'text-[#C4D8F5]'}`}>{d.weekday}</span>
                  <span className="relative flex size-7 items-center justify-center rounded-full text-[13px] font-bold" style={{ backgroundColor: bg, color: ink }}>
                    {d.dayOfMonth}
                  </span>
                </button>
              )
            })}
      </div>
      {strip.error && <p className="mt-2 text-center text-[12px] text-white/80" role="status" data-testid="home-week-error">{strip.error}</p>}
    </div>
  )
}

// FOMO 02's faces: element mascots stand in for people (the design note: mascots, not real faces, no consent needed)
const OPENS_MASCOTS = ['/images/v2/mascot/01.webp', '/images/v2/mascot/02.webp', '/images/v2/mascot/03.webp']

/** FOMO 03's number counts up once (Figma note 03: "ตัวเลขวิ่งนับขึ้นครั้งเดียว"); reduced motion shows it at once. */
function CountUp({ to, reduce }: { to: number; reduce: boolean }) {
  const [n, setN] = React.useState(reduce ? to : 0)
  React.useEffect(() => {
    if (reduce || to <= 0) { setN(to); return }
    let raf = 0
    const t0 = performance.now()
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 900)
      setN(Math.round(to * (1 - Math.pow(1 - k, 3))))
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, reduce])
  return <>{n.toLocaleString('th-TH')}</>
}

export function HomeFortuneCard(p: HomeFortuneCardProps) {
  const reduce = useReducedMotion() === true
  const pct = Math.max(0, Math.min(100, Math.round(p.percent)))
  const { fill, ink } = gradeFill(p.grade, p.verdict)
  const dayLoading = p.dayColors === undefined
  const day = p.dayColors ?? []
  const showDay = dayLoading || day.length > 0
  const showChart = p.chartColors.length > 0
  const fullHref = p.date ? `/v2/calendar/${p.date}` : '/v2/calendar'
  const dayWord = p.dayWord || 'วันนี้'
  return (
    <section id="today-fortune" data-testid="home-fortune-card" className="overflow-hidden rounded-[26px] bg-v3-sapphire font-ibm">
      {/* header (55755:950): date line + เปิดปฏิทินของฉัน */}
      <div className="flex items-center justify-between gap-3 px-4 pt-4 max-[399px]:pt-3">
        <p data-testid="fortune-date" className="min-w-0 truncate text-[13px] font-medium text-[#FAF7F4]">
          ดวง{dayWord}{p.strip && p.monthLine ? ` · ${p.monthLine}` : p.dateLine ? ` · ${p.dateLine}` : ''}
        </p>
        <Link href="/v2/calendar" data-testid="home-open-calendar" className="flex shrink-0 items-center gap-[3px] text-[13px] font-bold text-v3-lime">
          เปิดปฏิทินของฉัน
          <ArrowIcon />
        </Link>
      </div>

      {p.strip && <WeekStrip strip={p.strip} reduce={reduce} />}

      <div className="relative overflow-hidden">
      {/* the dim lives on this wrapper: framer-motion writes an inline opacity on the motion.div below,
          which would override a class there */}
      <div className={`transition-opacity duration-150 ${p.bodyLoading ? 'opacity-40' : ''}`} data-testid="home-fortune-body-wrap">
      <AnimatePresence mode="wait" initial={false} custom={p.direction ?? 1}>
      <motion.div
        key={p.bodyKey ?? 'today'}
        custom={p.direction ?? 1}
        variants={{
          enter: (dir: number) => ({ opacity: 0, x: reduce ? 0 : dir * 28 }),
          center: { opacity: 1, x: 0 },
          exit: (dir: number) => ({ opacity: 0, x: reduce ? 0 : dir * -28 }),
        }}
        initial="enter"
        animate="center"
        exit="exit"
        transition={{ duration: reduce ? 0.12 : 0.2, ease: 'easeOut' }}
        data-testid="home-fortune-body"
        data-day={p.bodyKey ?? ''}
        aria-busy={p.bodyLoading || undefined}
        className="flex flex-col gap-4 p-4 max-[399px]:gap-3 max-[399px]:px-[14px] max-[399px]:pb-[14px] max-[399px]:pt-3"
      >
        {/* grade row (55755:990) */}
        <div className="flex items-center gap-[14px]">
          <div
            data-testid="home-fortune-grade-box"
            className="flex size-[60px] shrink-0 flex-col items-center justify-center rounded-[14px] font-bold"
            style={{ backgroundColor: fill, color: ink }}
          >
            {p.grade.trim() && <p data-testid="fortune-grade" className="text-[32px] leading-none tracking-[-1px]">{p.grade.trim()}</p>}
            <p data-testid="fortune-pct" className={p.grade.trim() ? 'text-[11px] opacity-90' : 'text-[20px]'}>{pct}%</p>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p data-testid="fortune-headline" className="text-[length:clamp(16px,4.7vw,19px)] font-bold leading-[1.38] text-white">{p.headline}</p>
            <div className="h-[7px] w-full overflow-hidden rounded-[4px] bg-white/[0.18]" role="presentation">
              <div data-testid="home-fortune-bar" className="h-full rounded-[4px]" style={{ width: `${pct}%`, backgroundColor: fill }} />
            </div>
          </div>
        </div>

        {/* glass panel (55755:998) */}
        <div className="flex flex-col gap-2 rounded-[20px] bg-[rgba(33,33,33,0.2)] p-3 max-[399px]:gap-1.5 max-[399px]:py-2.5">
          <FacetLine label={`เหมาะกับ${dayWord}`} text={p.suitable} tone="#76DDA0" icon="check" testId="home-fortune-suitable" />
          <div className="h-px w-full bg-white/[0.12]" />
          <FacetLine label="ควรเลี่ยง" text={p.avoid} tone="#FF968C" icon="x" testId="home-fortune-avoid" />
          {(showDay || showChart) && (
            <>
              <div className="h-px w-full bg-white/[0.12]" />
              <div className="flex items-end gap-[14px]" data-testid="home-fortune-colors">
                {showDay && <ColorGroup label={`สีมงคล${dayWord}`} chips={day} loading={dayLoading} testId="home-fortune-day-colors" />}
                {showDay && showChart && <div className="h-[30px] w-px shrink-0 bg-white/[0.14]" aria-hidden />}
                {showChart && <ColorGroup label="สีตามพื้นดวง" chips={p.chartColors} testId="home-fortune-chart-colors" />}
              </div>
            </>
          )}
        </div>

        {/* actions (55755:1031): ดูดวงฉันแบบเต็ม + แชร์ให้เพื่อน (slice 6) side by side; without onShare the link spans the row */}
        <div className={p.onShare ? 'grid grid-cols-2 gap-2' : ''}>
          <Link
            href={fullHref}
            data-testid="home-fortune-full"
            className="flex w-full items-center justify-center whitespace-nowrap rounded-full bg-v3-lime p-[14px] text-[15px] font-bold text-v3-sapphire max-[399px]:px-2 max-[399px]:py-[11px] max-[399px]:text-[14px]"
          >
            ดูดวงฉันแบบเต็ม
          </Link>
          {p.onShare && (
            <button
              type="button"
              data-testid="home-fortune-share"
              onClick={p.onShare}
              disabled={p.shareBusy}
              aria-busy={p.shareBusy || undefined}
              className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-white/45 bg-white/10 p-[13px] text-[15px] font-bold text-white disabled:opacity-60 max-[399px]:px-2 max-[399px]:py-[10px] max-[399px]:text-[14px]"
            >
              <ShareIcon />
              แชร์ให้เพื่อน
            </button>
          )}
        </div>
        {p.shareNote && (
          <p role="status" data-testid="home-fortune-share-note" className="-mt-2 text-center text-[12px] font-medium text-[#FFE082]">{p.shareNote}</p>
        )}
        {/* FOMO 03 (Figma 55755:9944): the same row as 02 with up to three friends' photos, 22 px, overlapping 7 px;
            the first friend's name 13 px bold white, the rest 13 px medium #E8F0FC. It replaces 02 in place. */}
        {p.friendsOpened ? (
          <div data-testid="home-fortune-friends-opened" className="-mt-1 flex items-center justify-center gap-2">
            <span aria-hidden className="flex">
              {p.friendsOpened.faces.slice(0, 3).map((f, i, all) => (
                <span key={`${f.name}-${i}`} className={`relative grid size-[22px] place-items-center overflow-hidden rounded-full bg-[#2F6DBA] text-[10px] font-bold text-white ring-1 ring-white/70 ${i < all.length - 1 ? '-mr-[7px]' : ''}`}>
                  {f.pictureUrl ? <Image src={f.pictureUrl} alt="" fill sizes="22px" className="object-cover" /> : f.name.trim().charAt(0)}
                </span>
              ))}
            </span>
            <span className="whitespace-nowrap text-[13px]">
              <span data-testid="home-fortune-friends-opened-name" className="font-bold text-white">{p.friendsOpened.name}</span>
              <span className="font-medium text-[#E8F0FC]">
                {p.friendsOpened.before}
                {p.friendsOpened.count !== null ? <CountUp to={p.friendsOpened.count} reduce={reduce} /> : null}
                {p.friendsOpened.after}
              </span>
            </span>
          </div>
        ) : p.opensLine ? (
          <div data-testid="home-fortune-opens" className="-mt-1 flex items-center justify-center gap-2">
            <span aria-hidden className="flex">
              {OPENS_MASCOTS.map((src, i) => (
                <span key={src} className={`relative size-[22px] overflow-hidden rounded-full bg-white ring-1 ring-white/70 ${i < OPENS_MASCOTS.length - 1 ? '-mr-[7px]' : ''}`}>
                  <Image src={src} alt="" fill sizes="22px" className="object-cover object-top" />
                </span>
              ))}
            </span>
            <span className="whitespace-nowrap text-[13px] font-medium text-[#E8F0FC]">{p.opensLine}</span>
          </div>
        ) : null}
      </motion.div>
      </AnimatePresence>
      </div>
      {p.bodyLoading && (
        <span className="pointer-events-none absolute inset-0 grid place-items-center" data-testid="home-fortune-body-loading" aria-hidden>
          <span className="size-8 animate-spin rounded-full border-[3px] border-white/30 border-t-v3-lime motion-reduce:animate-none" />
        </span>
      )}
      </div>
    </section>
  )
}

export default HomeFortuneCard
