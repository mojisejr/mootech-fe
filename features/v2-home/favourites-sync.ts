// features/v2-home/favourites-sync.ts — ฟีเจอร์โปรดของฉัน จำไว้กับบัญชี (CIEL mumate-home-v3-001 slice 14).
// The device's localStorage stays the first read (instant, and the fallback when the account cannot be reached);
// the account (/api/v2/home-favourites) wins once it answers. An account that never saved anything takes the
// device's pins, once. Every change is written to both.
import { parseFavourites, sameFavourites } from './shortcuts'

export const FAVOURITES_ROUTE = '/api/v2/home-favourites'

/** Which list to show once the account has answered. server: null = never saved, undefined = unreachable. PURE */
export function pickFavourites(local: readonly string[], server: readonly string[] | null | undefined): { keys: string[]; moveUp: boolean } {
  if (server === undefined) return { keys: [...local], moveUp: false }
  if (server === null) return { keys: [...local], moveUp: local.length > 0 }
  return { keys: [...server], moveUp: false }
}

/** The account's list; null when never saved; undefined when it could not be read (not signed in, offline, 503). */
export async function loadAccountFavourites(): Promise<string[] | null | undefined> {
  try {
    const res = await fetch(FAVOURITES_ROUTE, { credentials: 'same-origin' })
    if (!res.ok) return undefined
    const body = (await res.json().catch(() => null)) as { keys?: unknown } | null
    if (!body || !('keys' in body)) return undefined
    if (body.keys === null) return null
    return parseFavourites(JSON.stringify(body.keys))
  } catch {
    return undefined
  }
}

/** Best effort: a failed write leaves the device's copy, and the next change tries again. */
export async function saveAccountFavourites(keys: readonly string[]): Promise<boolean> {
  try {
    const res = await fetch(FAVOURITES_ROUTE, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keys }),
    })
    return res.ok
  } catch {
    return false
  }
}

export { sameFavourites }
