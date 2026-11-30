// features/v2-home/fortune-share.ts — what home's แชร์ให้เพื่อน sends (Home v3 slice 6). PURE
// Figma 55755:1031 puts แชร์ให้เพื่อน beside ดูดวงฉันแบบเต็ม. Home shares through the app's own share system
// (lib/v2/share-invite.ts shareAsInvite): the member's invite link with a snapshot, which the friend's
// /invite page and its og:image draw as a card. The owner settled the content (2026-11-30, plan rev 0.8):
// the date, grade and percent, the headline, that day's lucky colours and one เหมาะกับ line; never the avoid
// line, a birth date or anything else personal. The day shared is the day shown on the card.
import type { ShareOgParams } from '@/lib/v2/share-invite'
import { formatThaiLongDate } from '@/utils/formate-date-thai'

/** a neutral brand mascot: the member's own mascot is derived from the birth year, so it is not shared */
export const SHARE_IMAGE = '/images/v2/mascot/01.webp'

export type DayShareInput = {
  /** the ISO day shown on the card */
  date: string
  /** today's ISO day */
  today: string
  grade: string
  percent: number
  headline: string
  /** the engine's "a / b / c" list; only the first item is shared */
  suitable: string
  /** that day's lucky colour names */
  colors: readonly string[]
  /** grade colour for the card's bar */
  gradeColor: string
}

export type DayShare = { title: string; text: string; og: ShareOgParams }

const firstItem = (list: string) => (list ?? '').split(/\s*\/\s*/).map((s) => s.trim()).find(Boolean) ?? ''

export function dayShare(d: DayShareInput): DayShare {
  const isToday = !d.date || d.date === d.today
  const day = isToday ? 'วันนี้' : `วันที่ ${Number(d.date.slice(8, 10))}`
  const pct = Math.max(0, Math.min(100, Math.round(d.percent)))
  const grade = d.grade.trim()
  const score = grade ? `เกรด ${grade} ${pct}%` : `${pct}%`
  const headline = d.headline.trim()
  const title = isToday ? 'ดวงวันนี้ของฉัน' : `ดวง${day} ของฉัน`
  const lines = [
    `${score}${headline ? ` — ${headline}` : ''}`,
    firstItem(d.suitable) ? `เหมาะกับ${day}: ${firstItem(d.suitable)}` : '',
    d.colors.length ? `สีมงคล${day}: ${d.colors.join(' · ')}` : '',
  ].filter(Boolean)
  return {
    title,
    text: `${title}: ${score}${headline ? ` — ${headline}` : ''} · มาดูดวงของคุณกับ Mumate`,
    og: {
      title,
      subtitle: formatThaiLongDate(d.date || d.today) || undefined,
      summary: lines.join('\n'),
      tag: 'ดวงรายวัน',
      image: SHARE_IMAGE,
      skills: [{ label: `ดวง${day}`, percent: pct, grade: grade || '—', color: d.gradeColor, top: true }],
      // the friend's /invite page draws the shared card only for a public snapshot with its text; a share in this
      // app is public by the team's rule (เอ็ม 2026-09-26, consent at sign-up), as the card screens do. fullText =
      // the summary, so the page shows the image, the summary and the grade bar once (it dedups the two).
      isPublic: true,
      fullText: lines.join('\n'),
    },
  }
}

/** the share line's answer → the note under the buttons, with the engine's own amount */
export function shareNote(earn: { awarded?: boolean; capped?: boolean; earnedQi?: number } | null, result: 'shared' | 'copied' | 'failed'): string {
  if (result === 'failed') return 'แชร์ไม่สำเร็จ ลองอีกครั้ง'
  const copied = result === 'copied' ? 'คัดลอกลิงก์แล้ว ส่งให้เพื่อนได้เลย' : ''
  const qi = earn?.awarded && typeof earn.earnedQi === 'number' && earn.earnedQi > 0
    ? `รับ +${earn.earnedQi} QI แล้ว 🎉`
    : earn?.capped ? 'วันนี้รับ QI จากการแชร์ไปแล้ว' : ''
  return [copied, qi].filter(Boolean).join(' · ')
}
