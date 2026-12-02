// features/course/course-progress.ts — FOMO 16, course progress (CIEL mumate-home-v3-001 slice 12). PURE.
// Figma FOMO page 55755:7253, note 16 (55755:10974): a line in the course's progress card,
// "เรียนอีก 4 บทก็จบคอร์ส" + a "รับ 30 QI" pill, while a course is started and not finished; a tap opens the
// next lesson. Progress is recorded per member and episode: an episode counts once 90% of its video has been played
// (seconds actually played, so skipping to the end does not count).

/** An episode counts as learned once its video has played this far, or has ended. */
export const LEARNED_AT = 0.9

export type CourseProgressView = {
  /** episodes learned, by number */
  learned: number[]
  /** every episode of the course, in order */
  total: number
  /** the QI paid once when the last episode is learned; null when the course has no reward */
  reward: number | null
  /** true once the reward has been paid */
  rewarded?: boolean
}

export function learnedCount(p: CourseProgressView): number {
  return new Set(p.learned.filter((n) => Number.isInteger(n) && n >= 1 && n <= p.total)).size
}

/** The first episode not learned yet, in order; null when every episode is learned. */
export function nextEpisode(p: CourseProgressView): number | null {
  const done = new Set(p.learned)
  for (let ep = 1; ep <= p.total; ep++) if (!done.has(ep)) return ep
  return null
}

/** The card shows once a course is started and until it is finished. */
export function showProgress(p: CourseProgressView | null | undefined): p is CourseProgressView {
  if (!p || !(p.total > 0)) return false
  const n = learnedCount(p)
  return n >= 1 && n < p.total
}

/** The card's head line and percent — Figma 55755:10890 "เรียนไปแล้ว 2 จาก 6 บท" · "33%". */
export function progressHead(p: CourseProgressView): { text: string; percent: number } {
  const n = learnedCount(p)
  return { text: `เรียนไปแล้ว ${n} จาก ${p.total} บท`, percent: Math.round((n / p.total) * 100) }
}

/** 16 — Figma 55755:10897 "เรียนอีก 4 บทก็จบคอร์ส" and the pill "รับ 30 QI" (no pill without a reward). */
export function progressFomo(p: CourseProgressView): { line: string; pill: string | null } {
  const left = p.total - learnedCount(p)
  const pill = typeof p.reward === 'number' && p.reward > 0 && !p.rewarded ? `รับ ${p.reward.toLocaleString('th-TH')} QI` : null
  return { line: `เรียนอีก ${left} บทก็จบคอร์ส`, pill }
}

/** Has this play reached the learned mark? Counts seconds actually played, so seeking to the end does not count
 *  (the reward is paid on completion). A step of more than MAX_STEP seconds between two reports is a seek. */
export const MAX_STEP = 2
export function playedStep(prev: number, now: number): number {
  const d = now - prev
  return d > 0 && d <= MAX_STEP ? d : 0
}
export function reachedLearned(played: number, duration: number): boolean {
  return duration > 0 && played / duration >= LEARNED_AT
}
