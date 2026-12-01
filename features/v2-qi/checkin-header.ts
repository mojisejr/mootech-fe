// features/v2-qi/checkin-header.ts — FOMO 08 (Figma FOMO page note 08, plan slice 8). PURE
// The check-in card's header on the account screen and on /v2/qi/checkin reads "เช็คอิน N วันติด อย่าให้ขาดวันนี้"
// while a streak of two or more days is alive and today is not checked in yet; otherwise it keeps its name.
// `streak` and `done` come from features/v2-qi/qi-model.ts (checkinStreak counts back from yesterday until today
// is claimed), the same helpers home's FOMO strip uses, so the two never disagree.
export const CHECKIN_TITLE = 'เช็คอินต่อเนื่อง'

export function checkinHeader(streak: number, done: boolean): string {
  return !done && streak >= 2 ? `เช็คอิน ${streak} วันติด อย่าให้ขาดวันนี้` : CHECKIN_TITLE
}
