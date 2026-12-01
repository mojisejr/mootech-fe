// features/v2-home/fomo-opens.ts — FOMO 02 (Figma FOMO page note 02, plan slice 10). PURE
// Under the fortune card's buttons: "วันนี้มี N คนเปิดดวงแล้ว", from the real count of members who opened today's
// fortune (/api/v2/fortune-opens-today; the owner chose the real number). The member's own open is counted, so
// the line waits for at least one other member: "วันนี้มี 1 คน" would only be talking about the reader.
// Friends who opened today (FOMO 03) replace it in slice 11.
export const OPENS_MIN = 2

export function opensTodayLine(members: number | null | undefined): string | null {
  if (typeof members !== 'number' || !Number.isFinite(members) || members < OPENS_MIN) return null
  return `วันนี้มี ${Math.floor(members).toLocaleString('th-TH')} คนเปิดดวงแล้ว`
}
