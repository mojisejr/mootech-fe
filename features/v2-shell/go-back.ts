// features/v2-shell/go-back.ts — the one rule every v2 back button follows: pressing it always leaves the screen.
//
// It replaces `if (history.length > 1) history.back()`, which was copied into each back button. history.length
// counts the entries AHEAD too, so a screen that is the first entry of its tab but has been returned to (open a
// day from a link, look at the shop, come back) still answers "there is a page before this one"; back() then
// does nothing at all and the button is dead.
import Router from 'next/router'

/** how long a back() may take to show it is leaving (popstate / pagehide) before the fallback goes instead */
export const BACK_WAIT_MS = 700

/** is there an earlier page of THIS app? The Navigation API knows; without it history.length is the best guess. */
function mayGoBack(): boolean {
  const nav = (window as unknown as { navigation?: { canGoBack?: boolean } }).navigation
  if (typeof nav?.canGoBack === 'boolean') return nav.canGoBack
  return window.history.length > 1
}

/** Go back one page. False = there is nowhere to go back to and nothing was done (a link follows its own href). */
export function goBack(fallbackHref: string): boolean {
  if (typeof window === 'undefined' || !mayGoBack()) return false
  let leaving = false
  const onLeave = () => { leaving = true }
  window.addEventListener('popstate', onLeave)
  window.addEventListener('pagehide', onLeave)
  window.history.back()
  window.setTimeout(() => {
    window.removeEventListener('popstate', onLeave)
    window.removeEventListener('pagehide', onLeave)
    if (!leaving) void Router.push(fallbackHref)
  }, BACK_WAIT_MS)
  return true
}

/** onClick for a back <Link href={href}>: back when there is a page to go back to, the link's own href otherwise. */
export function backLinkClick(href: string) {
  return (e: { preventDefault: () => void }) => { if (goBack(href)) e.preventDefault() }
}
