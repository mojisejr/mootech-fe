// features/v2-home/components/FomoStrip.tsx — the FOMO strip under home's greeting (Home v3 slice 3).
// Figma FOMO page, fomo-01 (55755:9043): a pale strip with a dot, the message, and a solid pill at the end.
// The colour says what kind of prompt it is (team meeting 2026-11-24, item 1):
//   time    ส้ม     = time-limited or a promotion   (the design's own example: เซียมซีฟรี… · หมดเที่ยงคืน)
//   connect ฟ้าอ่อน  = a connection, e.g. a couple reading
//   goal    เขียว    = a goal, e.g. keeping a check-in streak
// The orange values are read off the design; green and light blue follow the same recipe (pale ground, a
// light border, one strong accent for the dot and the pill).
import Link from 'next/link'

export type FomoTone = 'time' | 'connect' | 'goal'

export const FOMO_TONE: Record<FomoTone, { ground: string; border: string; accent: string }> = {
  time: { ground: '#FFF4E0', border: '#FED799', accent: '#E88C15' },
  connect: { ground: '#EAF4FD', border: '#AED6F6', accent: '#3A8EDB' },
  goal: { ground: '#EAF7EE', border: '#AEDDBC', accent: '#2E9E5B' },
}

export function FomoStrip({ tone, text, pill, href, testId }: { tone: FomoTone; text: string; pill: string; href: string; testId: string }) {
  const c = FOMO_TONE[tone]
  return (
    <Link
      href={href}
      data-testid={testId}
      data-tone={tone}
      className="mb-3 flex min-h-[46px] items-center gap-2.5 rounded-[14px] border py-2 pl-3.5 pr-2 font-ibm"
      style={{ backgroundColor: c.ground, borderColor: c.border }}
    >
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: c.accent }} />
      <span className="min-w-0 flex-1 text-[14px] font-medium leading-5 text-[#16202D]">{text}</span>
      <span className="shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-bold leading-5 text-white" style={{ backgroundColor: c.accent }}>
        {pill}
      </span>
    </Link>
  )
}

export default FomoStrip
