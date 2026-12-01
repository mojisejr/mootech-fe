// features/v2-friends/components/FriendFomoRow.tsx — the friend FOMO row (04 on home, 06 on the picker).
// Slice 11. The FOMO page's friend colour (ฟ้าอ่อน): #EAF3FF ground, #C4D8F5 hairline, #1455A4 accent — the same
// tones as the home strip's "connect" line. Up to three friend photos, then the line; the whole row is the tap.
import Image from 'next/image'
import Link from 'next/link'
import React, { type ReactNode } from 'react'

export type FriendFace = { name: string; pictureUrl: string }

function Face({ f, i }: { f: FriendFace; i: number }) {
  return (
    <span
      className={`relative grid size-6 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-[#EAF3FF] bg-[#1455A4] text-[11px] font-bold text-white ${i > 0 ? '-ml-2' : ''}`}
    >
      {f.pictureUrl ? <Image src={f.pictureUrl} alt="" fill sizes="24px" style={{ objectFit: 'cover' }} /> : <span>{f.name.trim().charAt(0) || '?'}</span>}
    </span>
  )
}

/** Thai has no word spaces, so the browser may break inside a word ("ดู|กลับ"). The copy's own spaces are its
 *  phrase breaks: each phrase stays whole and the line wraps only between them. */
function Phrases({ text }: { text: string }) {
  const parts = text.split(' ')
  return <>{parts.map((w, i) => <React.Fragment key={i}><span className="whitespace-nowrap">{w}</span>{i < parts.length - 1 ? ' ' : null}</React.Fragment>)}</>
}

export function FriendFomoRow({ faces, children, onClick, href, testId, busy }: {
  faces: FriendFace[]
  children: ReactNode
  /** a button (the picker fills the friend in) … */
  onClick?: () => void
  /** … or a link (home opens the love screen with that friend) */
  href?: string
  testId: string
  busy?: boolean
}) {
  const cls = 'flex w-full items-center gap-2 rounded-[14px] border border-[#C4D8F5] bg-[#EAF3FF] px-3 py-2.5 text-left font-ibm'
  const body = (
    <>
      <span aria-hidden className="flex shrink-0 items-center">
        {faces.slice(0, 3).map((f, i) => <Face key={i} f={f} i={i} />)}
      </span>
      <span className="min-w-0 flex-1 text-[13px] font-medium leading-5 text-[#16202D]">{typeof children === 'string' ? <Phrases text={children} /> : children}</span>
      <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0 text-[#1455A4]" fill="none"><path d="M7.5 5l5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </>
  )
  if (href) return <Link href={href} data-testid={testId} className={cls}>{body}</Link>
  return (
    <button type="button" onClick={onClick} disabled={busy} aria-busy={busy} data-testid={testId} className={cls}>
      {body}
    </button>
  )
}
