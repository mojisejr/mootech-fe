// features/v2-home/fomo-free.ts — home's FOMO prompts from the free daily use (Home v3 slice 4). PURE
// Figma FOMO page 55755:7253:
//   01 · แถบใต้คำทักทาย   main message "เซียมซีฟรีของวันนี้ยังไม่ได้เสี่ยง · หมดเที่ยงคืน" (orange: time-limited)
//   12 · ป้ายบนไอคอนฟีเจอร์โปรด "ฟรีวันนี้", unless the strip is already saying the same thing
// The engine gives a FREE member ONE use a day shared by the cards, เซียมซี and the phone reading, counted per
// Thai day (bazi-sft-dataset src/lib/bazi/qi/quota.ts: FREE_LIMIT card free 1, period_key = todayBangkok()).
// So the prompts read the same entitlements the account screen reads (tier + quota.card), show only to a FREE
// member who has not used it today, and all go together once it is spent. PLUS (10 a day) and PRO (no limit)
// get none: nothing of theirs runs out at midnight. An unknown tier or a malformed quota shows nothing.
import type { Entitlements } from '@/features/v2-qi/qi-model'

export const SIAMSI_HREF = '/v2/fortune/sage'

/** favourites (features/v2-home/shortcuts.ts keys) that draw on the free daily use */
export const FREE_POOL_KEYS: readonly string[] = ['sian', 'oracle', 'spirit', 'phone']

/** true = the day's free use is still there · false = spent, or not a FREE member · null = unknown */
export function freeUseToday(ent: Entitlements | null | undefined): boolean | null {
  if (!ent || typeof ent.tier !== 'string') return null
  if (ent.tier !== 'free') return false
  const q = ent.quota?.card
  if (!q || !Number.isFinite(q.used) || !Number.isFinite(q.limit)) return null
  return q.limit > 0 && q.used < q.limit
}

export type StripMessage = 'siamsi' | 'streak' | 'element' | null

/** the strip shows one message: time-limited, then the check-in streak (lost tonight), then the five-element
 *  goal (slice 7), as the design ranks them and the owner ordered them (2026-11-30) */
export function stripMessage(freeToday: boolean | null | undefined, streak: number | null | undefined, elementGoal?: unknown): StripMessage {
  if (freeToday === true) return 'siamsi'
  if (streak && streak >= 1) return 'streak'
  if (elementGoal) return 'element'
  return null
}

/** favourites that wear ฟรีวันนี้: the pool, minus เซียมซี while the strip is already saying it */
export function freeBadgeKeys(freeToday: boolean | null | undefined, strip: StripMessage): string[] {
  if (freeToday !== true) return []
  return FREE_POOL_KEYS.filter((k) => !(k === 'sian' && strip === 'siamsi'))
}

/** owner-accepted wording (the design's own, 2026-11-30) */
export const siamsiText = 'เซียมซีฟรีของวันนี้ยังไม่ได้เสี่ยง'
export const siamsiPill = 'หมดเที่ยงคืน'
export const freeTodayBadge = 'ฟรีวันนี้'
