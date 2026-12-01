// features/v2-fortune/siamsi-draw-label.ts — FOMO 07 (Figma FOMO page note 07, plan slice 8). PURE
// The เซียมซี shake button says "เสี่ยงฟรีวันนี้" while today's free use is still there, and "เสี่ยงอีกครั้ง · N QI"
// once the next draw costs QI. The answer comes from the same card pool the engine charges
// (/api/v2/card-quota → bazi /api/qi/feature-check, peekUse): FREE 1 a day, PLUS 10 a day, PRO no limit
// (freeRemaining -1). PRO, a credit, or an unread quota keep the page's plain labels: nothing runs out for them,
// and a guess must never promise a free draw.
import type { CardQuota } from '@/pages/api/v2/card-quota'

export const FREE_DRAW_LABEL = 'เสี่ยงฟรีวันนี้'
export const INTRO_LABEL = 'กดเพื่อเสี่ยงทาย'
export const AGAIN_LABEL = 'เสี่ยงอีกครั้ง'
export const paidAgainLabel = (cost: number) => `${AGAIN_LABEL} · ${cost} QI`

/** today's limited free pool still has a draw (PRO's unlimited -1 is not "today's free use") */
export function freeDrawToday(q: CardQuota | null | undefined): boolean {
  return !!q && q.nextSource === 'free' && q.freeRemaining > 0
}

/** the next draw is charged in QI (or would be, if the member has too little) */
function costsQi(q: CardQuota | null | undefined): q is CardQuota {
  return !!q && q.cost > 0 && (q.nextSource === 'qi' || (q.nextSource === null && q.affordable === false))
}

/** the intro's shake button */
export function introDrawLabel(q: CardQuota | null | undefined): string {
  if (freeDrawToday(q)) return FREE_DRAW_LABEL
  if (costsQi(q)) return paidAgainLabel(q.cost)
  return INTRO_LABEL
}

/** the result screen's draw-again button; it used to say "· 10 QI" to everyone */
export function againDrawLabel(q: CardQuota | null | undefined): string {
  if (freeDrawToday(q)) return FREE_DRAW_LABEL
  if (costsQi(q)) return paidAgainLabel(q.cost)
  return AGAIN_LABEL
}
