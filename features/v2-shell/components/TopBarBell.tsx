// features/v2-shell/components/TopBarBell.tsx — the notification bell shared by every v2 top-bar
// (home, calendar day-header, service hub). ฟีม: "the bell on every page is the same thing — make it one
// shared component, reused." Extracted from home's local BellButton (V2HomeScreen) + calendar's inline bell.
//
// TWO axes are props so the behaviour and look each change in ONE place:
//   • BEHAVIOUR — pass `href` → renders a <Link> (nav, e.g. → /v2/calendar/notifications); pass `onClick`
//     → renders a <button> (in-page action, e.g. open a panel). Exactly one. This is the "single point of
//     change" ฟีม asked for: to make the bell go to the notifications page everywhere, give every call an
//     href — no page is rewritten.
//   • SKIN — `variant`: 'solid' (every page: cyan ground, lime solid glyph, unread-dot slot) · 'mate'
//     (calendar: mate-gradient ground, lime glyph). The skins are DIFFERENT today (that's the reality บอง
//     found — 3 pages, not 1 look); each variant reproduces its page's CURRENT pixels EXACTLY so nothing
//     shifts. When ฟีม picks ONE unified look, delete the other variant (or flip the default) — one edit.
//
// ⚠️ 2026-08-03 — the 'mate' variant is NO LONGER USED anywhere. ฟีม answered the "which look wins" question
// directly ("กระดิ่ง + avatar รวมเป็นแบบเดียวทั้ง app มันควรจะเป็นแบบนั้น"), so the calendar flow now renders
// the same solid/sapphire skin as home and service. Kept, not deleted (Rule 1): it is the record of what the
// calendar screens looked like before the unification, and re-instating it is a one-word prop change.
import Link from 'next/link'
import type { ReactNode } from 'react'

type Variant = 'solid' | 'mate'
type TopBarBellProps = {
  variant?: Variant
  /** nav target — renders a <Link>. Mutually exclusive with onClick. */
  href?: string
  /** in-page action — renders a <button>. Mutually exclusive with href. */
  onClick?: () => void
  /** unread indicator (solid skin only — the dot the home bell already reserves). */
  hasUnread?: boolean
  /** accessible label (default "การแจ้งเตือน"). */
  label?: string
  /** test hook (e.g. the calendar bell's existing "header-notif-bell"). */
  testId?: string
}

// Each variant reproduces its source page's exact bell markup — same wrapper classes, same glyph, same
// stroke — so swapping a page onto this component moves ZERO pixels.
const SKIN: Record<Variant, { wrap: string; glyph: ReactNode }> = {
  // Figma Home v3 (55755:915) bell: the cyan ground stays; the glyph is basil:notification-on-solid filled
  // lime #E1FF00, in place of the white outline bell. Changed on every page at once, because the bell is one
  // look across the app (owner, 2026-12-01: "เปลี่ยนทุกหน้า").
  solid: {
    wrap: 'relative grid size-10 shrink-0 place-items-center rounded-full bg-v3-cyan text-v3-lime',
    glyph: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="basil:notification-on-solid" />
        <path d="Vector" />
        <path d="M6.429 2.413C6.55508 2.26253 6.61713 2.06862 6.60184 1.87291C6.58655 1.6772 6.49513 1.49528 6.34722 1.36621C6.1993 1.23715 6.00668 1.17122 5.8107 1.18259C5.61472 1.19395 5.43101 1.2817 5.299 1.427L4.007 2.907C3.27438 3.74657 2.86024 4.81697 2.837 5.931L2.78 8.65C2.77589 8.84891 2.85096 9.04131 2.98871 9.18487C3.12646 9.32843 3.31559 9.41139 3.5145 9.4155C3.71341 9.41961 3.90581 9.34454 4.04937 9.20679C4.19293 9.06904 4.27589 8.87991 4.28 8.681L4.336 5.963C4.35204 5.20073 4.63557 4.46836 5.137 3.894L6.429 2.413Z" />
        <path d="Vector_2" />
        <path d="M6.237 7.7C6.30416 6.63014 6.77652 5.62608 7.55792 4.89224C8.33933 4.15839 9.37103 3.74993 10.443 3.75H11V3C11 2.73478 11.1054 2.48043 11.2929 2.29289C11.4804 2.10536 11.7348 2 12 2C12.2652 2 12.5196 2.10536 12.7071 2.29289C12.8946 2.48043 13 2.73478 13 3V3.75H13.557C14.629 3.74993 15.6607 4.15839 16.4421 4.89224C17.2235 5.62608 17.6958 6.63014 17.763 7.7L17.984 11.234C18.0694 12.5812 18.5218 13.8794 19.292 14.988C19.4514 15.2171 19.5487 15.4835 19.5747 15.7613C19.6006 16.0392 19.5541 16.319 19.4399 16.5736C19.3256 16.8281 19.1474 17.0488 18.9226 17.2142C18.6978 17.3795 18.4341 17.4838 18.157 17.517L14.75 17.925V19C14.75 19.7293 14.4603 20.4288 13.9445 20.9445C13.4288 21.4603 12.7293 21.75 12 21.75C11.2707 21.75 10.5712 21.4603 10.0555 20.9445C9.53973 20.4288 9.25 19.7293 9.25 19V17.925L5.843 17.516C5.56609 17.4827 5.30251 17.3784 5.07785 17.2131C4.85318 17.0478 4.67508 16.8273 4.56085 16.5729C4.44662 16.3184 4.40014 16.0388 4.42592 15.7611C4.4517 15.4834 4.54888 15.2171 4.708 14.988C5.47824 13.8794 5.93057 12.5812 6.016 11.234L6.237 7.7ZM10.75 19C10.75 19.3315 10.8817 19.6495 11.1161 19.8839C11.3505 20.1183 11.6685 20.25 12 20.25C12.3315 20.25 12.6495 20.1183 12.8839 19.8839C13.1183 19.6495 13.25 19.3315 13.25 19V18.25H10.75V19Z" />
        <path d="Vector_3" />
        <path d="M17.643 1.355C17.4932 1.48577 17.4014 1.67069 17.3879 1.86909C17.3744 2.06749 17.4403 2.26314 17.571 2.413L18.863 3.893C19.3643 4.46776 19.6475 5.20051 19.663 5.963L19.72 8.68C19.722 8.77849 19.7435 8.87562 19.783 8.96583C19.8226 9.05605 19.8795 9.13759 19.9506 9.20579C20.0217 9.274 20.1055 9.32753 20.1973 9.36334C20.2891 9.39915 20.387 9.41654 20.4855 9.4145C20.584 9.41247 20.6811 9.39105 20.7713 9.35148C20.8615 9.31191 20.9431 9.25495 21.0113 9.18387C21.0795 9.11279 21.133 9.02897 21.1688 8.93719C21.2047 8.84542 21.222 8.74749 21.22 8.649L21.163 5.931C21.1398 4.81697 20.7256 3.74657 19.993 2.907L18.701 1.427C18.5702 1.27719 18.3853 1.18545 18.1869 1.17194C17.9885 1.15844 17.7929 1.22429 17.643 1.355Z" />
      </svg>
    ),
  },
  mate: {
    wrap: 'grid size-10 place-items-center rounded-full bg-gradient-to-br from-v3-mate-teal to-v3-mate-purple',
    glyph: (
      <svg viewBox="0 0 24 24" className="size-6 text-v3-lime" fill="none" aria-hidden>
        <path d="M12 3.5a5 5 0 0 1 5 5v3l1.4 2.4a1 1 0 0 1-.86 1.5H6.46a1 1 0 0 1-.86-1.5L7 11.5v-3a5 5 0 0 1 5-5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M10 18a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
}

export function TopBarBell({ variant = 'solid', href, onClick, hasUnread = false, label = 'การแจ้งเตือน', testId }: TopBarBellProps) {
  const skin = SKIN[variant]
  const dot = variant === 'solid' && hasUnread
    ? <span aria-hidden data-testid="unread-dot" className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-v3-pumpkin ring-2 ring-white" />
    : null

  if (href) {
    return (
      <Link href={href} aria-label={label} data-testid={testId} className={skin.wrap}>
        {skin.glyph}
        {dot}
      </Link>
    )
  }
  return (
    <button type="button" aria-label={label} data-testid={testId} onClick={onClick} className={skin.wrap}>
      {skin.glyph}
      {dot}
    </button>
  )
}
