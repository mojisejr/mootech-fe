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

export type FriendMatchView = { percent: number | null; grade: string | null; elementTh: ElementTh | null }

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
    if (percent === null && elementTh === null) continue
    out.set(x.friendId, { percent, grade, elementTh })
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
