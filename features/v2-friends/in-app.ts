// features/v2-friends/in-app.ts — friends in the app, the client side (CIEL mumate-home-v3-001 slice 11).
// The route is pages/api/v2/friends/in-app.ts; the rules are in lib/v2/friend-link.ts. PURE: types + copy.
//
// Figma FOMO page 55755:7253 (the colour is ฟ้าอ่อน, "about a friend"):
//   04 · home, ดวงสมพงศ์ header  "แพรวาดูดวงคู่กับคุณแล้ว ได้ 82% คุณยังไม่ได้เปิดดู"
//   06 · the picker              "มี 2 คนดูดวงคู่กับคุณแล้ว คุณยังไม่ได้ดูกลับ"
// Both show only from a recorded run by an invite-code friend, and nothing shows when the read fails.

export type InAppFriendView = { pairId: string; name: string; pictureUrl: string; linked: boolean }
export type RanWithMeView = { pairId: string; name: string; pictureUrl: string; percent: number | null; grade: string | null }
export type InAppFriends = { friends: InAppFriendView[]; ranWithMe: RanWithMeView[] }

export const IN_APP_LABEL = 'เพื่อนในแอป'

/** The love screen, with `?with=<pairId>` filling that friend in (04's and 06's tap). */
export function lookBackHref(pairId: string): string {
  return `/v2/service/compatibility/love?with=${encodeURIComponent(pairId)}`
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || ''

/** 04 — the newest one. The score is left out when their stored result has none — never a made-up number. */
export function ranWithMeLine(r: RanWithMeView | undefined | null): string | null {
  if (!r) return null
  const who = firstName(r.name)
  if (!who) return null
  const score = typeof r.percent === 'number' && Number.isFinite(r.percent) ? ` ได้ ${Math.round(r.percent)}%` : ''
  return `${who}ดูดวงคู่กับคุณแล้ว${score} คุณยังไม่ได้เปิดดู`
}

/** 04 laid out as Figma 55755:9759 draws it: the first line with the score in the accent colour, then
 *  "คุณยังไม่ได้เปิดดู" on its own line. Same words as ranWithMeLine. */
export function ranWithMeParts(r: RanWithMeView | undefined | null): { lead: string; score: string | null; tail: string } | null {
  if (!r) return null
  const who = firstName(r.name)
  if (!who) return null
  const score = typeof r.percent === 'number' && Number.isFinite(r.percent) ? `ได้ ${Math.round(r.percent)}%` : null
  return { lead: `${who}ดูดวงคู่กับคุณแล้ว`, score, tail: 'คุณยังไม่ได้เปิดดู' }
}

/** 06 — how many are waiting for a look back. One person is named; two or more are counted. */
export function lookBackLine(list: RanWithMeView[] | undefined | null): string | null {
  const n = Array.isArray(list) ? list.length : 0
  if (n === 0) return null
  if (n === 1) {
    const who = firstName(list![0].name)
    return who ? `${who}ดูดวงคู่กับคุณแล้ว คุณยังไม่ได้ดูกลับ` : 'มี 1 คนดูดวงคู่กับคุณแล้ว คุณยังไม่ได้ดูกลับ'
  }
  return `มี ${n} คนดูดวงคู่กับคุณแล้ว คุณยังไม่ได้ดูกลับ`
}

/** Read the route's answer defensively: anything malformed is "no friends", never a thrown screen. */
export function parseInAppFriends(raw: unknown): InAppFriends | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as { friends?: unknown; ranWithMe?: unknown }
  const s = (v: unknown) => (typeof v === 'string' ? v : '')
  const friends = Array.isArray(o.friends)
    ? o.friends.filter((f) => f && typeof f === 'object' && s((f as { pairId?: unknown }).pairId)).map((f) => {
        const x = f as Record<string, unknown>
        return { pairId: s(x.pairId), name: s(x.name), pictureUrl: s(x.pictureUrl), linked: x.linked === true }
      })
    : []
  const ranWithMe = Array.isArray(o.ranWithMe)
    ? o.ranWithMe.filter((f) => f && typeof f === 'object' && s((f as { pairId?: unknown }).pairId)).map((f) => {
        const x = f as Record<string, unknown>
        return {
          pairId: s(x.pairId), name: s(x.name), pictureUrl: s(x.pictureUrl),
          percent: typeof x.percent === 'number' && Number.isFinite(x.percent) ? x.percent : null,
          grade: typeof x.grade === 'string' && x.grade ? x.grade : null,
        }
      })
    : []
  return { friends, ranWithMe }
}
