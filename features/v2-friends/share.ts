// features/v2-friends/share.ts — what a friend in the app sees of me (CIEL mumate-home-v3-001 slice 33). PURE.
// Figma noti-02 (55726:3441). Its fourth row, ดวงรายวันแบบย่อ, is not here: no screen shows a friend's daily reading,
// and a switch that changes nothing would promise the member something untrue.
export type FriendShare = { element: boolean; birthday: boolean; match: boolean }

export const SHARE_ROWS: ReadonlyArray<{ key: keyof FriendShare; label: string }> = [
  { key: 'element', label: 'ธาตุและนิสัยโดยรวม' },
  { key: 'birthday', label: 'วันและเดือนเกิด (ไม่มีปี)' },
  { key: 'match', label: 'ให้เขาดูความเข้ากันกับคุณ' },
]

/** One switch flipped. A match reading names both elements, so it is never on while the element is off. */
export function flipShare(s: FriendShare, key: keyof FriendShare): FriendShare {
  const next = { ...s, [key]: !s[key] }
  if (key === 'element' && !next.element) next.match = false
  if (key === 'match' && next.match) next.element = true
  return next
}

/** The request body's share → a usable one, or null when a choice is missing or is not true/false. */
export function parseShare(raw: unknown): FriendShare | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (typeof o.element !== 'boolean' || typeof o.birthday !== 'boolean' || typeof o.match !== 'boolean') return null
  return { element: o.element, birthday: o.birthday, match: o.match && o.element }
}

/** Figma noti-03: "แชร์ธาตุ วันเดือนเกิด และความเข้ากันให้เขาเห็น", saying only what is shared. */
export function shareLine(s: FriendShare): string {
  const on = [s.element ? 'ธาตุ' : '', s.birthday ? 'วันเดือนเกิด' : '', s.match ? 'ความเข้ากัน' : ''].filter(Boolean)
  if (on.length === 0) return 'ยังไม่แชร์อะไรให้เขาเห็น'
  const list = on.length === 1 ? on[0] : on.length === 2 ? `${on[0]}และ${on[1]}` : `${on[0]} ${on[1]} และ${on[2]}`
  return `แชร์${list}ให้เขาเห็น`
}
