// features/v2-friends/friend-match.ts — the friends list's element filter and match pill (CIEL mumate-home-v3-001
// slice 16). PURE. Figma friends-01-list (55726:1555): chips "ทั้งหมด N · ไฟ · ไม้ · ดิน · ทอง · น้ำ" with counts,
// an element pill on each row, and "เข้ากัน NN%" coloured by score. Both come from GET /api/v2/friends/match:
// the newest love reading the member ran on that friend row. A friend without one shows neither and is counted
// only under ทั้งหมด.
import { GRADE_STEP_COLOR, gradeStep } from '@/lib/v2/grade-scale'

export const ELEMENT_ORDER = ['ไฟ', 'ไม้', 'ดิน', 'ทอง', 'น้ำ'] as const
export type ElementTh = (typeof ELEMENT_ORDER)[number]

/** Figma's chip and pill colours per element */
export const ELEMENT_STYLE: Record<ElementTh, { bg: string; ink: string }> = {
  ไฟ: { bg: '#FBEAE8', ink: '#C0453C' },
  ไม้: { bg: '#E6F4EC', ink: '#2E9E6B' },
  ดิน: { bg: '#F7EEE1', ink: '#A0763A' },
  ทอง: { bg: '#FDF3E0', ink: '#8A5A0C' },
  น้ำ: { bg: '#E4F1F7', ink: '#1B7FA8' },
}

export type FriendMatchView = { percent: number | null; grade: string | null; elementTh: ElementTh | null; private?: boolean; iHid?: boolean }

const isElement = (v: unknown): v is ElementTh => typeof v === 'string' && (ELEMENT_ORDER as readonly string[]).includes(v)

/** The route's answer → friend row id → match. Anything malformed is dropped. */
export function parseMatches(raw: unknown): Map<string, FriendMatchView> {
  const out = new Map<string, FriendMatchView>()
  const list = (raw as { matches?: unknown } | null)?.matches
  if (!Array.isArray(list)) return out
  for (const m of list) {
    const x = m as { friendId?: unknown; percent?: unknown; grade?: unknown; elementTh?: unknown }
    if (typeof x?.friendId !== 'string' || !x.friendId) continue
    const percent = typeof x.percent === 'number' && Number.isFinite(x.percent) ? Math.round(x.percent) : null
    const grade = typeof x.grade === 'string' && x.grade ? x.grade : null
    const elementTh = isElement(x.elementTh) ? x.elementTh : null
    const priv = (x as { private?: unknown }).private === true
    const iHid = (x as { iHid?: unknown }).iHid === true
    if (percent === null && elementTh === null && !priv && !iHid) continue
    out.set(x.friendId, { percent, grade, elementTh, ...(priv ? { private: true } : null), ...(iHid ? { iHid: true } : null) })
  }
  return out
}

/** "เข้ากัน NN%" in the grade's colour (Figma: 91 #2E7D32, 82 #43A047, 74 #66BB6A, 58 #CDDC39 — the grade scale). */
export function matchPill(m: FriendMatchView | undefined | null): { text: string; ink: string } | null {
  if (!m || m.percent === null) return null
  const grade = m.grade ?? gradeOfPercent(m.percent)
  return { text: `เข้ากัน ${m.percent}%`, ink: GRADE_STEP_COLOR[gradeStep(grade)].ink }
}

function gradeOfPercent(p: number): string {
  if (p >= 90) return 'A'
  if (p >= 80) return 'B+'
  if (p >= 70) return 'B'
  if (p >= 60) return 'B-'
  if (p >= 50) return 'C+'
  if (p >= 45) return 'C'
  return 'D'
}

/** Counts per element, in chip order, only elements that occur. */
export function elementCounts(ids: readonly string[], matches: Map<string, FriendMatchView>): Array<{ el: ElementTh; n: number }> {
  const n = new Map<ElementTh, number>()
  for (const id of ids) {
    const el = matches.get(id)?.elementTh
    if (el) n.set(el, (n.get(el) ?? 0) + 1)
  }
  return ELEMENT_ORDER.filter((el) => n.has(el)).map((el) => ({ el, n: n.get(el)! }))
}

export function byElement<T extends { id: string }>(rows: readonly T[], matches: Map<string, FriendMatchView>, el: ElementTh | null): T[] {
  return el ? rows.filter((r) => matches.get(r.id)?.elementTh === el) : [...rows]
}

const TH_MONTH_ABBR = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
/** slice 19 — an in-app friend's birth as day and month only ('26 ส.ค.'), never the year or time. PURE */
export function birthDayMonth(dob: unknown): string {
  const s = dob instanceof Date ? dob.toISOString().slice(0, 10) : typeof dob === 'string' ? dob.slice(0, 10) : ''
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return ''
  const mo = Number(m[2]) - 1
  const d = Number(m[3])
  return mo >= 0 && mo < 12 && d >= 1 && d <= 31 ? `${d} ${TH_MONTH_ABBR[mo]}` : ''
}

/** slice 19 — ส่วนตัว: the friend hid their reading from me (from the list row or the match route). PURE */
export function isPrivate(f: { id: string; private?: boolean }, matches: Map<string, FriendMatchView>): boolean {
  return f.private === true || matches.get(f.id)?.private === true
}

export type FriendSort = 'recent' | 'match' | 'name'
/** slice 19 — Figma's "ล่าสุด ⌄": newest added first (the list arrives oldest first), best match, or name. PURE */
export function sortFriends<T extends { id: string; name?: string | null }>(rows: readonly T[], matches: Map<string, FriendMatchView>, sort: FriendSort): T[] {
  if (sort === 'recent') return [...rows].reverse()
  if (sort === 'name') return [...rows].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'th'))
  const p = (r: T) => matches.get(r.id)?.percent ?? -1
  return [...rows].sort((a, b) => p(b) - p(a))
}
