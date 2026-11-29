// features/v2-home/components/HomeFortuneCard.tsx — home's "ดวงวันนี้" card as designed (Home v3 slice 2).
// Figma "Mumate app V3" Home v3 55755:915 → daily-card 55755:948 (header 55755:949 · body 55755:988).
//
// Home-only on purpose. The shared <DailyFortuneCard/> stays exactly as it is for ปฏิทินดวง (its calendar
// variant); home stops using it, so nothing this file does can move a pixel on the calendar.
//
// What is in this slice and what is not:
//   • header line + เปิดปฏิทินของฉัน, the grade box with its percent and bar, the glass panel with
//     เหมาะกับวันนี้ / ควรเลี่ยง, the two colour rows, and ดูดวงฉันแบบเต็ม across the full row.
//   • NOT the seven-day strip (slice 5) and NOT แชร์ให้เพื่อน (no share image or friend landing yet —
//     owner, 2026-11-30: the card shows no button that does nothing).
//   • The header shows today's full date for now. The design's "month only" header belongs with the strip,
//     which carries the day numbers; it changes in slice 5.
import Link from 'next/link'
import { GRADE_STEP_COLOR, TIER_INK, gradeStep, gradeTier } from '@/lib/v2/grade-scale'
import type { ColorChip } from '../fortune-colors'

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
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        {loading
          ? <span className="h-[22px] w-16 animate-pulse rounded-full bg-white/15 motion-reduce:animate-none" aria-hidden />
          : chips.map((c) => <Chip key={c.name} chip={c} />)}
      </div>
    </div>
  )
}

export function HomeFortuneCard(p: HomeFortuneCardProps) {
  const pct = Math.max(0, Math.min(100, Math.round(p.percent)))
  const { fill, ink } = gradeFill(p.grade, p.verdict)
  const dayLoading = p.dayColors === undefined
  const day = p.dayColors ?? []
  const showDay = dayLoading || day.length > 0
  const showChart = p.chartColors.length > 0
  const fullHref = p.date ? `/v2/calendar/${p.date}` : '/v2/calendar'
  return (
    <section data-testid="home-fortune-card" className="overflow-hidden rounded-[26px] bg-v3-sapphire font-ibm">
      {/* header (55755:950): date line + เปิดปฏิทินของฉัน */}
      <div className="flex items-center justify-between gap-3 px-4 pt-4">
        <p data-testid="fortune-date" className="min-w-0 truncate text-[13px] font-medium text-[#FAF7F4]">
          ดวงวันนี้{p.dateLine ? ` · ${p.dateLine}` : ''}
        </p>
        <Link href="/v2/calendar" data-testid="home-open-calendar" className="flex shrink-0 items-center gap-[3px] text-[13px] font-bold text-v3-lime">
          เปิดปฏิทินของฉัน
          <ArrowIcon />
        </Link>
      </div>

      <div className="flex flex-col gap-4 p-4">
        {/* grade row (55755:990) */}
        <div className="flex items-center gap-[14px]">
          <div
            data-testid="home-fortune-grade-box"
            className="flex size-[88px] shrink-0 flex-col items-center justify-center rounded-[16px] font-bold"
            style={{ backgroundColor: fill, color: ink }}
          >
            {p.grade.trim() && <p data-testid="fortune-grade" className="text-[52px] leading-none tracking-[-2px]">{p.grade.trim()}</p>}
            <p data-testid="fortune-pct" className={p.grade.trim() ? 'text-[13px] opacity-90' : 'text-[26px]'}>{pct}%</p>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p data-testid="fortune-headline" className="text-[19px] font-bold leading-[1.38] text-white">{p.headline}</p>
            <div className="h-[7px] w-full overflow-hidden rounded-[4px] bg-white/[0.18]" role="presentation">
              <div data-testid="home-fortune-bar" className="h-full rounded-[4px]" style={{ width: `${pct}%`, backgroundColor: fill }} />
            </div>
          </div>
        </div>

        {/* glass panel (55755:998) */}
        <div className="flex flex-col gap-2 rounded-[20px] bg-[rgba(33,33,33,0.2)] p-3">
          <FacetLine label="เหมาะกับวันนี้" text={p.suitable} tone="#76DDA0" icon="check" testId="home-fortune-suitable" />
          <div className="h-px w-full bg-white/[0.12]" />
          <FacetLine label="ควรเลี่ยง" text={p.avoid} tone="#FF968C" icon="x" testId="home-fortune-avoid" />
          {(showDay || showChart) && (
            <>
              <div className="h-px w-full bg-white/[0.12]" />
              <div className="flex items-end gap-[14px]" data-testid="home-fortune-colors">
                {showDay && <ColorGroup label="สีมงคลวันนี้" chips={day} loading={dayLoading} testId="home-fortune-day-colors" />}
                {showDay && showChart && <div className="h-[30px] w-px shrink-0 bg-white/[0.14]" aria-hidden />}
                {showChart && <ColorGroup label="สีตามพื้นดวง" chips={p.chartColors} testId="home-fortune-chart-colors" />}
              </div>
            </>
          )}
        </div>

        {/* actions (55755:1031) — แชร์ให้เพื่อน left out until sharing exists */}
        <Link
          href={fullHref}
          data-testid="home-fortune-full"
          className="flex w-full items-center justify-center rounded-full bg-v3-lime p-[14px] text-[15px] font-bold text-v3-sapphire"
        >
          ดูดวงฉันแบบเต็ม
        </Link>
      </div>
    </section>
  )
}

export default HomeFortuneCard
