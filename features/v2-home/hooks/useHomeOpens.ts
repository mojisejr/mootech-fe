// features/v2-home/hooks/useHomeOpens.ts — today's count of members who opened their fortune (FOMO 02, slice 10),
// and the invite-code friends among them who allow it to be seen (FOMO 03, slice 11).
// Read once, after the member's own fortune has landed (so their open is already recorded); null = unknown → no line.
import { useEffect, useState } from 'react'
import type { FortuneOpensToday } from '@/pages/api/v2/fortune-opens-today'
import type { FriendsOpenedToday } from '@/features/v2-friends/in-app'

export function useHomeOpens(enabled: boolean): FriendsOpenedToday | null {
  const [opens, setOpens] = useState<FriendsOpenedToday | null>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    void (async () => {
      try {
        const res = await fetch('/api/v2/fortune-opens-today')
        const body = res.ok ? ((await res.json().catch(() => null)) as FortuneOpensToday | null) : null
        if (!alive) return
        if (typeof body?.members !== 'number') { setOpens(null); return }
        const friends = Array.isArray(body.friends)
          ? body.friends.filter((f) => f && typeof f.name === 'string' && f.name.trim()).map((f) => ({ name: f.name, pictureUrl: typeof f.pictureUrl === 'string' ? f.pictureUrl : '' }))
          : []
        setOpens({ members: body.members, friends })
      } catch {
        if (alive) setOpens(null)
      }
    })()
    return () => {
      alive = false
    }
  }, [enabled])
  return opens
}
