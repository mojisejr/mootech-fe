// features/v2-home/fomo-qi.ts — home's FOMO lines that read the QI wallet (Home v3 slice 3). PURE
// Figma "Mumate app V3" FOMO page 55755:7253:
//   11 · ชิป QI          "+5 ฟรี" on the QI chip; a tap shows "QI ฟรี +5 รอคุณอยู่". Shows while today's daily QI
//                        is unclaimed, gone once it is claimed.
//   01 · แถบใต้คำทักทาย   one of its messages: "เช็คอินมาแล้ว 3 วันติด อย่าให้ขาดวันนี้".
// Both are decided here from the same wallet the check-in screen reads, with the check-in screen's own
// helpers (features/v2-qi/qi-model.ts), so home and /v2/qi/checkin can never disagree on "checked in today"
// or on the streak. Unknown data shows nothing: never a guessed count.
import { checkedInToday, checkinStreak, type QiCatalog, type Wallet } from '@/features/v2-qi/qi-model'

export type QiFomo = {
  /** 11 — today's unclaimed daily QI (the catalog's daily_login amount); null = no badge */
  freeQi: number | null
  /** 01 — the streak still alive and not yet extended today; null = no line */
  streak: number | null
  /** slice 7 — the five-element bonus (wuxing_matrix) is in the wallet's recent history */
  elementBonusReceived?: boolean
}

export const CHECKIN_HREF = '/v2/qi/checkin'

/** the catalog's daily check-in amount, or null when the catalog is missing or malformed */
export function dailyLoginQi(catalog: QiCatalog | null | undefined): number | null {
  const qi = catalog?.earn?.find((l) => l?.code === 'daily_login')?.qi
  return typeof qi === 'number' && Number.isFinite(qi) && qi > 0 ? qi : null
}

/** null = the wallet could not be read (or has no history list): no FOMO line at all. */
export function qiFomo(wallet: Wallet | null | undefined, dailyQi: number | null, today: string): QiFomo | null {
  if (!wallet || !Array.isArray(wallet.history)) return null
  const elementBonusReceived = wallet.history.some((h) => h.reason === 'qi:earn:wuxing_matrix')
  if (checkedInToday(wallet.history, today)) return { freeQi: null, streak: null, elementBonusReceived }
  const streak = checkinStreak(wallet.history, today)
  return { freeQi: dailyQi, streak: streak >= 1 ? streak : null, elementBonusReceived }
}

/** owner-accepted wording (the design's own, 2026-11-30) */
export const freeQiBadge = (n: number) => `+${n} ฟรี`
export const freeQiBubble = (n: number) => `QI ฟรี +${n} รอคุณอยู่`
/** the strip puts the words first and the pill last, as the design's strip does */
export const streakText = (n: number) => `เช็คอินมาแล้ว ${n} วันติด`
export const streakPill = 'อย่าให้ขาดวันนี้'
export const streakLine = (n: number) => `${streakText(n)} ${streakPill}`
