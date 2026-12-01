// features/v2-friends/components/FriendFomoRow.tsx — the friend FOMO row (04 on home, 06 on the picker).
// Slice 11. The FOMO page's friend colour (ฟ้าอ่อน): #EAF3FF ground, #C4D8F5 hairline, #1455A4 accent — the same
// tones as the home strip's "connect" line. Friend photos, then the line; the whole row is the tap, with no chevron.
// Sizes are Figma's: 04 (55755:9757) one 34px photo, gap 10, pl 10 pr 14 py 10, radius 16, line-height 1.5;
// 06 (55755:10672) up to three 22px photos overlapping by 7px, gap 8, px 12 py 10, radius 14.
import Image from 'next/image'
import Link from 'next/link'
import React, { type ReactNode } from 'react'

export type FriendFace = { name: string; pictureUrl: string }

const VARIANT = {
  home: { row: 'gap-2.5 rounded-2xl py-2.5 pl-2.5 pr-3.5', face: 'size-[34px] text-sm', px: '34px', text: 'leading-[1.5]' },
  picker: { row: 'gap-2 rounded-[14px] px-3 py-2.5', face: 'size-[22px] text-[10px]', px: '22px', text: 'leading-normal' },
} as const

function Face({ f, i, v }: { f: FriendFace; i: number; v: keyof typeof VARIANT }) {
  return (
    <span
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#1455A4] font-bold text-white ${VARIANT[v].face} ${i > 0 ? '-ml-[7px] ring-1 ring-[#EAF3FF]' : ''}`}
    >
      {f.pictureUrl ? <Image src={f.pictureUrl} alt="" fill sizes={VARIANT[v].px} style={{ objectFit: 'cover' }} /> : <span>{f.name.trim().charAt(0) || '?'}</span>}
    </span>
  )
}

/** Thai has no word spaces, so the browser may break inside a word ("ดู|กลับ"). The copy's own spaces are its
 *  phrase breaks: each phrase stays whole and the line wraps only between them. */
function Phrases({ text }: { text: string }) {
  const parts = text.split(' ')
  return <>{parts.map((w, i) => <React.Fragment key={i}><span className="whitespace-nowrap">{w}</span>{i < parts.length - 1 ? ' ' : null}</React.Fragment>)}</>
}

export function FriendFomoRow({ faces, children, onClick, href, testId, busy, variant = 'picker' }: {
  faces: FriendFace[]
  /** 'home' = 04 under the ดวงสมพงศ์ title; 'picker' = 06 under the latest-compat link */
  variant?: keyof typeof VARIANT
  children: ReactNode
  /** a button (the picker fills the friend in) … */
  onClick?: () => void
  /** … or a link (home opens the love screen with that friend) */
  href?: string
  testId: string
  busy?: boolean
}) {
  const cls = `flex w-full items-center border border-[#C4D8F5] bg-[#EAF3FF] text-left font-ibm ${VARIANT[variant].row}`
  const body = (
    <>
      <span aria-hidden className="flex shrink-0 items-center">
        {faces.slice(0, 3).map((f, i) => <Face key={i} f={f} i={i} v={variant} />)}
      </span>
      <span className={`min-w-0 flex-1 text-[13px] font-medium text-[#16202D] ${VARIANT[variant].text}`}>{typeof children === 'string' ? <Phrases text={children} /> : children}</span>
    </>
  )
  if (href) return <Link href={href} data-testid={testId} className={cls}>{body}</Link>
  return (
    <button type="button" onClick={onClick} disabled={busy} aria-busy={busy} data-testid={testId} className={cls}>
      {body}
    </button>
  )
}
