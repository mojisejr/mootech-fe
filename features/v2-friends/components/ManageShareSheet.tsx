// features/v2-friends/components/ManageShareSheet.tsx — "เลือกสิ่งที่แชร์" from the friends manage sheet (slice 33).
import { useEffect, useState } from 'react'
import type { FriendShare } from '../share'
import { parseShare } from '../share'
import { FriendShareSheet } from './FriendShareSheet'

export function ManageShareSheet({ friendId, name, pictureUrl, onClose, onSaved, onFailed }: {
  friendId: string
  name: string
  pictureUrl?: string | null
  onClose: () => void
  onSaved: () => void
  /** what is shared now could not be read: the sheet is not shown, because it would show a guess */
  onFailed: () => void
}) {
  const [now, setNow] = useState<FriendShare | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void (async () => {
      const r = await fetch(`/api/v2/friends/requests?friendId=${encodeURIComponent(friendId)}`).catch(() => null)
      const share = r?.ok ? parseShare(((await r.json().catch(() => null)) as { share?: unknown } | null)?.share) : null
      if (!alive) return
      if (share) setNow(share)
      else onFailed()
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [friendId])

  const save = async (share: FriendShare) => {
    setBusy(true); setError(null)
    const r = await fetch('/api/v2/friends/requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ friendId, action: 'share', share }) }).catch(() => null)
    setBusy(false)
    if (r?.ok) onSaved()
    else setError('บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง')
  }
  if (!now) return null
  return <FriendShareSheet name={name} pictureUrl={pictureUrl} initial={now} mode="edit" busy={busy} error={error} onClose={onClose} onAccept={(s) => void save(s)} />
}
