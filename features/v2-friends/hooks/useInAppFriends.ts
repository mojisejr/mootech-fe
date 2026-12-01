// features/v2-friends/hooks/useInAppFriends.ts — one read of /api/v2/friends/in-app (slice 11).
// null while loading or when the read failed: every FOMO line built on it then shows nothing.
import { useCallback, useEffect, useState } from 'react'
import { parseInAppFriends, type InAppFriends } from '../in-app'

export function useInAppFriends(enabled = true): InAppFriends | null {
  const [data, setData] = useState<InAppFriends | null>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    ;(async () => {
      try {
        const res = await fetch('/api/v2/friends/in-app')
        if (!res.ok) return
        const parsed = parseInAppFriends(await res.json())
        if (alive) setData(parsed)
      } catch {
        /* no line */
      }
    })()
    return () => { alive = false }
  }, [enabled])
  return data
}

export type LinkResult =
  | { ok: true; friend: { id: string; name: string; surname?: string; picture_url?: string } }
  | { ok: false; reason: 'quota' | 'no-birth' | 'failed' }

/** Pick an in-app friend: the server makes (or finds) my row that links to them and answers its id. */
export function useLinkInAppFriend() {
  return useCallback(async (pairId: string): Promise<LinkResult> => {
    try {
      const res = await fetch('/api/v2/friends/in-app', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pairId }),
      })
      if (res.status === 410) return { ok: false, reason: 'quota' }
      if (res.status === 422) return { ok: false, reason: 'no-birth' }
      if (!res.ok) return { ok: false, reason: 'failed' }
      const body = (await res.json()) as { friend?: { id?: unknown; name?: unknown; picture_url?: unknown } }
      const id = typeof body.friend?.id === 'string' ? body.friend.id : ''
      if (!id) return { ok: false, reason: 'failed' }
      return {
        ok: true,
        friend: {
          id,
          name: typeof body.friend?.name === 'string' ? body.friend.name : '',
          picture_url: typeof body.friend?.picture_url === 'string' ? body.friend.picture_url : undefined,
        },
      }
    } catch {
      return { ok: false, reason: 'failed' }
    }
  }, [])
}
