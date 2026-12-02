// features/course/course-done.ts — the course-finished screen's words (CIEL mumate-home-v3-001 slice 15). PURE
// Figma lc-06 (55745:327) is drawn for the calendar course: "ยินดีด้วย / คุณอ่านปฏิทินดวงเองได้แล้ว". The Life Matrix
// course has no frame, so its second line names the course instead. Figma's ใช้เวลา stat and สิ่งที่ปลดล็อก box
// are left out: the app records no watch time and has no badge or self-reading mode to unlock.
import type { CourseProgressView } from './course-progress'
import { learnedCount } from './course-progress'

export const DONE_HEADING: Record<string, [string, string]> = {
  calendar: ['ยินดีด้วย', 'คุณอ่านปฏิทินดวงเองได้แล้ว'],
  'life-matrix': ['ยินดีด้วย', 'คุณเรียนจบ Bazi Life Matrix แล้ว'],
}

export const DONE_SHARE_LABEL = 'แชร์ว่าเรียนจบ รับ +10 QI'
export const DONE_FOOTNOTE = 'กลับไปทบทวนบทเรียนได้ตลอด'

/** finished = every episode learned */
export function isFinished(p: CourseProgressView | null | undefined): p is CourseProgressView {
  return !!p && p.total > 0 && learnedCount(p) >= p.total
}

/** The stats row: บทเรียน always; ได้รับ only when the engine confirmed the reward was paid. */
export function doneStats(p: CourseProgressView & { paid?: boolean }): Array<{ label: string; value: string }> {
  const out = [{ label: 'บทเรียน', value: `${learnedCount(p)} / ${p.total}` }]
  if (p.paid === true && typeof p.reward === 'number' && p.reward > 0) out.push({ label: 'ได้รับ', value: `${p.reward.toLocaleString('th-TH')} QI` })
  return out
}
