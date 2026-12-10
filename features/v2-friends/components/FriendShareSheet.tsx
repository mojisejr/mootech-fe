// features/v2-friends/components/FriendShareSheet.tsx — what a friend sees of me (CIEL mumate-home-v3-001 slice 33).
// Figma noti-02-accept-consent (55726:3441): avatar 64; title 22 bold #22303F; source line 13 medium #2E9E6B; 14 line;
// rows on #F9F4F0 r16 p14 gap12, 15px, switch 42x26; footnote 12 #8C97A3; button h58 r999 #1455A4 / #E1FF00 18 bold;
// ไม่รับคำขอนี้ 15. One sheet for both moments: answering a request, and changing the choice later.
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { SheetShell } from '@/features/v2-profile/components/kit'
import { SHARE_ROWS, flipShare, type FriendShare } from '../share'
import { Portal } from './Portal'

export function FriendShareSheet({ name, pictureUrl, source, initial, mode, busy, error, onClose, onAccept, onDecline }: {
  name: string
  pictureUrl?: string | null
  /** where the request came from; shown only when answering one */
  source?: string
  initial: FriendShare
  mode: 'answer' | 'edit'
  busy: boolean
  error: string | null
  onClose: () => void
  onAccept: (share: FriendShare) => void
  onDecline?: () => void
}) {
  const [share, setShare] = useState<FriendShare>(initial)
  // Escape closes it, as the manage sheet does
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])
  const pic = (pictureUrl ?? '').trim()
  return (
    <Portal>
      <SheetShell label={mode === 'answer' ? `เป็นเพื่อนกับคุณ${name}` : 'เลือกสิ่งที่แชร์'} onClose={() => !busy && onClose()} className="!bg-white max-h-[92vh] overflow-y-auto">
        <div className="flex flex-col items-center" data-testid="friend-share-sheet">
          <span className="relative grid size-16 flex-none place-items-center overflow-hidden rounded-full bg-[#1455A4] text-[22px] font-bold text-white">
            {pic ? <Image src={pic} alt="" fill sizes="64px" style={{ objectFit: 'cover' }} /> : (name || '?').charAt(0)}
          </span>
          <h2 className="mt-3.5 text-center text-[22px] font-bold leading-[33px] text-[#22303F]">
            {mode === 'answer' ? `เป็นเพื่อนกับคุณ${name}` : `ให้คุณ${name}เห็นอะไรบ้าง`}
          </h2>
          {mode === 'answer' && source ? <p className="mt-2 text-center text-[13px] font-medium leading-5 text-[#2E9E6B]">{source}</p> : null}
          <p className="mt-2 text-center text-[14px] leading-[21px] text-[#5A6673]">
            {mode === 'answer' ? 'เลือกก่อนว่าจะให้เขาเห็นอะไรของคุณ เปลี่ยนทีหลังได้ตลอด' : 'เปลี่ยนได้ตลอด มีผลทันที'}
          </p>
          <div className="mt-3.5 flex w-full flex-col rounded-[16px] bg-[#F9F4F0] px-3.5 py-2">
            {SHARE_ROWS.map((r) => (
              <button key={r.key} type="button" role="switch" aria-checked={share[r.key]} disabled={busy} onClick={() => setShare((s) => flipShare(s, r.key))}
                data-testid={`friend-share-${r.key}`} className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left text-[15px] text-[#22303F]">
                <span>{r.label}</span>
                <span aria-hidden className={`relative h-[26px] w-[42px] flex-none rounded-full transition-colors ${share[r.key] ? 'bg-[#1455A4]' : 'bg-[#D5DAE0]'}`}>
                  <span className={`absolute top-[3px] size-5 rounded-full bg-white transition-[left] ${share[r.key] ? 'left-[19px]' : 'left-[3px]'}`} />
                </span>
              </button>
            ))}
          </div>
          <p className="mt-3.5 text-center text-[12px] leading-[18px] text-[#8C97A3]">เวลาเกิดและดวงเต็มของคุณไม่ถูกแชร์กับใครทั้งนั้น</p>
          {error ? <p role="alert" data-testid="friend-share-error" className="mt-2 text-center text-[13px] font-medium text-v3-error">{error}</p> : null}
          <button type="button" onClick={() => onAccept(share)} disabled={busy} data-testid="friend-share-accept"
            className="mt-3.5 h-[58px] w-full rounded-full bg-[#1455A4] text-[18px] font-bold text-[#E1FF00] disabled:opacity-60">
            {busy ? 'กำลังบันทึก…' : mode === 'answer' ? 'ยอมรับเป็นเพื่อน' : 'บันทึก'}
          </button>
          {onDecline ? (
            <button type="button" onClick={onDecline} disabled={busy} data-testid="friend-share-decline" className="mt-1 min-h-[44px] px-4 text-[15px] text-[#5A6673] disabled:opacity-60">ไม่รับคำขอนี้</button>
          ) : null}
        </div>
      </SheetShell>
    </Portal>
  )
}
