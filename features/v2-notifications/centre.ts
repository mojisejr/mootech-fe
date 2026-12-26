// features/v2-notifications/centre.ts — the notification centre's grouping, tabs and times (slice 18). PURE
// Figma noti-01 (55726:3541): tabs ทั้งหมด · เพื่อน N · ปฏิทิน N; day headings วันนี้ / เมื่อวาน; time on the right
// ("2 ชม." for recent, HH:mm otherwise); unread rows on #F6FAFF. Bangkok days, whatever the reader's timezone.
import { parseShare, type FriendShare } from '@/features/v2-friends/share'

/** slice 33 — a friend request: asked, both accepted, I accepted and they have not yet, I declined */
export type RequestKind = 'friend_request' | 'friend_accepted' | 'friend_waiting' | 'friend_declined'
const REQUEST_KINDS: readonly string[] = ['friend_request', 'friend_accepted', 'friend_waiting', 'friend_declined']
export const isRequest = (i: Pick<CentreView, 'kind'>): boolean => REQUEST_KINDS.includes(i.kind)

export type CentreView = {
  id: string
  group: 'friend' | 'calendar' | 'account'
  kind: 'good_day' | 'caution_day' | 'plan_expiry' | 'friend_ran' | 'friend_joined' | RequestKind
  title: string
  body: string
  url: string
  at: string
  pictureUrl?: string
  name?: string
  /** slice 33 — the invite pair a request is about, and where it came from */
  pairId?: string
  source?: string
  share?: FriendShare
}
export type Tab = 'all' | 'friend' | 'calendar'

const bkk = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600e3)
const bkkDay = (iso: string) => bkk(iso).toISOString().slice(0, 10)

export function parseCentre(raw: unknown): { items: CentreView[]; readAt: string | null } | null {
  const o = raw as { items?: unknown; readAt?: unknown } | null
  if (!o || !Array.isArray(o.items)) return null
  const s = (v: unknown) => (typeof v === 'string' ? v : '')
  const items = o.items.filter((x) => x && typeof x === 'object').map((x) => {
    const r = x as Record<string, unknown>
    return {
      id: s(r.id), group: r.group === 'calendar' || r.group === 'account' ? r.group : 'friend', kind: s(r.kind) as CentreView['kind'],
      title: s(r.title), body: s(r.body), url: s(r.url), at: s(r.at), pictureUrl: s(r.pictureUrl), name: s(r.name), pairId: s(r.pairId), source: s(r.source), share: parseShare(r.share) ?? undefined,
    } as CentreView
  }).filter((i) => i.id && i.title && !Number.isNaN(new Date(i.at).getTime()))
  return { items, readAt: typeof o.readAt === 'string' ? o.readAt : null }
}

export function tabCounts(items: readonly CentreView[]): Record<Tab, number> {
  return { all: items.length, friend: items.filter((i) => i.group === 'friend').length, calendar: items.filter((i) => i.group === 'calendar').length }
}

export function byTab(items: readonly CentreView[], tab: Tab): CentreView[] {
  return tab === 'all' ? [...items] : items.filter((i) => i.group === tab)
}

/** วันนี้ / เมื่อวาน / ก่อนหน้านี้, in order, empty sections dropped. */
export function groupByDay(items: readonly CentreView[], now: Date): Array<{ label: string; items: CentreView[] }> {
  const today = bkkDay(now.toISOString())
  const y = new Date(`${today}T00:00:00Z`)
  y.setUTCDate(y.getUTCDate() - 1)
  const yesterday = y.toISOString().slice(0, 10)
  const out = [{ label: 'วันนี้', items: [] as CentreView[] }, { label: 'เมื่อวาน', items: [] as CentreView[] }, { label: 'ก่อนหน้านี้', items: [] as CentreView[] }]
  for (const i of items) {
    const d = bkkDay(i.at)
    out[d === today ? 0 : d === yesterday ? 1 : 2].items.push(i)
  }
  return out.filter((g) => g.items.length > 0)
}

const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']

/** "N นาที" / "N ชม." within 6 hours, HH:mm today or yesterday, "d MMM" before. */
export function timeLabel(iso: string, now: Date): string {
  const t = new Date(iso).getTime()
  const mins = Math.floor((now.getTime() - t) / 60000)
  const today = bkkDay(now.toISOString())
  const d = bkk(iso)
  if (mins >= 0 && mins < 60) return `${Math.max(1, mins)} นาที`
  if (mins >= 60 && mins < 360 && bkkDay(iso) === today) return `${Math.floor(mins / 60)} ชม.`
  const y = new Date(`${today}T00:00:00Z`)
  y.setUTCDate(y.getUTCDate() - 1)
  const day = bkkDay(iso)
  if (day === today || day === y.toISOString().slice(0, 10)) return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
  return `${d.getUTCDate()} ${TH_MONTH[d.getUTCMonth()]}`
}

export function isUnread(i: CentreView, readAt: string | null): boolean {
  return !readAt || new Date(i.at).getTime() > new Date(readAt).getTime()
}

export const CALENDAR_ICON: Record<'good_day' | 'caution_day', { emoji: string; bg: string }> = {
  good_day: { emoji: '📅', bg: '#EAF3FF' },
  caution_day: { emoji: '⚠️', bg: '#FDF3E0' },
}
/** the account tile: the notice before a package ends */
export const ACCOUNT_ICON = { emoji: '⏳', bg: '#EAF3FF' }
