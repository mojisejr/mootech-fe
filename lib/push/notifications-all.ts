// lib/push/notifications-all.ts — the consent kind that holds "เปิดการแจ้งเตือนทั้งหมด" on the server (slice 31, part 4).
// Client-safe constants only: the settings screen writes it through /api/consent, and lib/push/allowed reads it.
export const NOTIFICATIONS_ALL_KIND = 'notifications_all'
export const NOTIFICATIONS_ALL_VERSION = '2026-12-14'

/** The latest answer of that kind in a /api/consent GET body; null when there is none or the body is unreadable. */
export function notificationsAllFrom(body: unknown): boolean | null {
  const list = (body as { consents?: unknown })?.consents
  if (!Array.isArray(list)) return null
  let best: { at: number; accepted: boolean } | null = null
  for (const c of list as Array<{ kind?: unknown; accepted?: unknown; createdAt?: unknown }>) {
    if (c?.kind !== NOTIFICATIONS_ALL_KIND || typeof c.accepted !== 'boolean') continue
    const at = Date.parse(String(c.createdAt ?? ''))
    const t = Number.isFinite(at) ? at : 0
    if (!best || t >= best.at) best = { at: t, accepted: c.accepted }
  }
  return best ? best.accepted : null
}
