// features/v2-fortune/siamsi-rare.ts — FOMO 15 (Figma FOMO page note 15, plan slice 9, revision 1.1). PURE
// On the เซียมซี result, "ใบนี้ออกแค่ N% ของคนที่เสี่ยงวันนี้" when the stick is rare today. The poysian deck has 21
// sticks, so an even share is about 4.8% and the design's "under 5%" would fire on most draws. The owner took the
// agent's line instead: at least 50 draws today, and a share under 2.5% (about half the even share). The share
// is real (today's draws from the engine, this draw included); nothing shows when the count is missing.
import type { SiamsiToday } from '@/pages/api/v2/siamsi-today'

export const RARE_MIN_DRAWS = 50
export const RARE_MAX_SHARE = 0.025

/** the badge text, or null when the stick is not rare today or the count cannot be trusted */
export function rareStickLabel(today: SiamsiToday | null | undefined, cardNo: number): string | null {
  if (!today || !Number.isFinite(today.total) || today.total < RARE_MIN_DRAWS) return null
  const n = Number(today.counts?.[String(cardNo)] ?? 0)
  if (!Number.isFinite(n) || n < 1) return null // this draw is recorded before the count is read; 0 = not ours
  const share = n / today.total
  if (share >= RARE_MAX_SHARE) return null
  const pct = share * 100
  return pct < 1 ? 'ใบนี้ออกไม่ถึง 1% ของคนที่เสี่ยงวันนี้' : `ใบนี้ออกแค่ ${Math.round(pct)}% ของคนที่เสี่ยงวันนี้`
}
