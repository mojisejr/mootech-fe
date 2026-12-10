// features/v2-notifications/FriendRequestRow.tsx — a friend request in the notification centre (slice 33).
// Figma noti-01 / noti-03 (55726:3541, 55726:3613): the row's own buttons, 36 high r999 px16 13 bold:
//   asked      ยอมรับ #1455A4/#E1FF00 · ไม่รับ #F0F2F4/#5A6673
//   friends    ดูดวงของเขา #EAF3FF/#1455A4
//   waiting    แก้ไขหรือยกเลิก: until they answer, I may change my choice or take it back
//   declined   the row fades and stays, with a way back for a slip of the finger
import { useState } from 'react'
import { FriendShareSheet } from '@/features/v2-friends/components/FriendShareSheet'
import type { FriendShare } from '@/features/v2-friends/share'
import type { CentreView } from './centre'

const BTN = 'h-9 rounded-full px-4 text-[13px] font-bold disabled:opacity-60'
const ALL: FriendShare = { element: true, birthday: true, match: true }

export function FriendRequestActions({ item, onChanged }: { item: CentreView; onChanged: () => void | Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const post = async (url: string, body: unknown): Promise<{ ok: boolean; body: Record<string, unknown> | null }> => {
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    return { ok: r?.ok === true, body: r ? ((await r.json().catch(() => null)) as Record<string, unknown> | null) : null }
  }
  const answer = async (body: Record<string, unknown>) => {
    if (busy) return
    setBusy(true); setError(null)
    const out = await post('/api/v2/friends/requests', { pairId: item.pairId, ...body })
    if (out.ok) { await onChanged(); setOpen(false) } else setError('ไม่สำเร็จ ลองใหม่อีกครั้ง')
    setBusy(false)
  }
  const see = async () => {
    if (busy) return
    setBusy(true); setError(null)
    const out = await post('/api/v2/friends/in-app', { pairId: item.pairId })
    const id = (out.body?.friend as { id?: unknown } | undefined)?.id
    if (out.ok && typeof id === 'string') { window.location.assign(`/v2/friends/${encodeURIComponent(id)}`); return }
    const said = out.body?.message
    setError(typeof said === 'string' && said ? said : 'เปิดไม่สำเร็จ ลองใหม่อีกครั้ง')
    setBusy(false)
  }

  return (
    <>
        <span className="mt-2 flex flex-wrap items-center gap-2">
          {item.kind === 'friend_request' && (
            <>
              <button type="button" disabled={busy} onClick={() => { setError(null); setOpen(true) }} data-testid={`notif-accept-${item.id}`} className={`${BTN} bg-[#1455A4] text-[#E1FF00]`}>ยอมรับ</button>
              <button type="button" disabled={busy} onClick={() => void answer({ action: 'decline' })} data-testid={`notif-decline-${item.id}`} className={`${BTN} bg-[#F0F2F4] text-[#5A6673]`}>ไม่รับ</button>
            </>
          )}
          {item.kind === 'friend_accepted' && (
            <button type="button" disabled={busy} onClick={() => void see()} data-testid={`notif-see-${item.id}`} className={`${BTN} bg-[#EAF3FF] text-[#1455A4]`}>ดูดวงของเขา</button>
          )}
          {item.kind === 'friend_declined' && (
            <button type="button" disabled={busy} onClick={() => { setError(null); setOpen(true) }} data-testid={`notif-undo-${item.id}`} className="min-h-9 text-[12px] font-medium text-[#1455A4] underline">เปลี่ยนใจ รับเป็นเพื่อน</button>
          )}
          {item.kind === 'friend_waiting' && (
            <button type="button" disabled={busy} onClick={() => { setError(null); setOpen(true) }} data-testid={`notif-change-${item.id}`} className="min-h-9 text-[12px] font-medium text-[#1455A4] underline">แก้ไขหรือยกเลิก</button>
          )}
        </span>
      {error && !open ? <span role="alert" className="mt-1 block text-[12px] text-v3-error">{error}</span> : null}
      {open && (
        <FriendShareSheet name={item.name ?? ''} pictureUrl={item.pictureUrl} source={item.source} initial={item.share ?? ALL} mode="answer" busy={busy} error={error}
          onClose={() => setOpen(false)} onAccept={(share) => void answer({ action: 'accept', share })}
          onDecline={item.kind !== 'friend_declined' ? () => void answer({ action: 'decline' }) : undefined} />
      )}
    </>
  )
}
