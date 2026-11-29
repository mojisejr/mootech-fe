// ปีชง 2570 — the page (ciel-os workstream mumate-taisui-2570-001). The static frame and stylesheet come from
// preview D; taisui-motion.ts runs the scroll stage and fills every scene from the reading.
import { useEffect, useRef } from 'react'

import { useV2Login } from '@/features/auth/hooks/useV2Login'
import { track as trackEvent } from '@/lib/analytics/track'
import type { AnalyticsEventName } from '@/lib/analytics/events'
import { REFERRAL_KEY } from '@/lib/browser/login-escape'
import type { TaisuiReading } from '@/lib/taisui/types'
import { LINE_OA_URL } from '@/features/v2-qi/components/LineOaCard'
import { withFreshPass } from '../fresh-pass'
import { oaClaimFrom } from '../oa-claim'
import { leaveQiAsk, leaveReturnMarker, takeQiAsk } from '../return'
import { TAISUI_CSS } from './taisui-css'
import { TAISUI_CSS_EXTRA } from './taisui-css-extra'
import { TAISUI_MARKUP } from './taisui-markup'
import { startTaisui, type Birth, type Me, type OaClaim, type ProOffer, type Sender } from './taisui-motion'

export type TaisuiScreenProps = { refCode: string | null; sender: Sender; proOffer: ProOffer }

const BIRTH_KEY = 'taisui:birth'
// revision 0.14: a login started at the Pro button lands back on the shop (same tab, so sessionStorage)
const NEXT_KEY = 'taisui:next'

async function postJson(url: string, body: unknown): Promise<Response> {
  return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) })
}

export function TaisuiScreen({ refCode, sender, proOffer }: TaisuiScreenProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  // revision 0.15: logins from this page ask LINE for its full add-friend screen
  const { onLineFriend } = useV2Login()
  const loginRef = useRef(onLineFriend)
  loginRef.current = onLineFriend

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const stop = startTaisui(root, {
      hasRef: Boolean(refCode),
      sender,
      loadReading: async (birth?: Birth) => {
        // A birth typed before login is kept for this tab, so the member does not type it twice.
        let b = birth
        if (!b) { try { const s = sessionStorage.getItem(BIRTH_KEY); if (s) b = JSON.parse(s) as Birth } catch { /* none */ } }
        const tryOnce = async (withBirth: Birth | undefined) => {
          const body = { ...(withBirth ? { birth: withBirth } : {}), ...(refCode ? { partnerRef: refCode } : {}) }
          const r = await withFreshPass(() => postJson('/api/taisui/reading', body))
          return r.ok ? { ok: true as const, reading: (await r.json()) as TaisuiReading } : { ok: false as const, status: r.status }
        }
        // A member's saved chart wins over a typed one.
        if (!birth) {
          const saved = await tryOnce(undefined)
          if (saved.ok || !b) return saved
          // A member whose profile has no birth typed one here before logging in: it is saved to the account
          // once, so the app does not ask for it again. A refused or failed save still reads the typed birth.
          if (saved.status === 409) {
            const put = await postJson('/api/taisui/save-birth', { birth: b })
            trackEvent('taisui_save_birth', { result: put.ok ? 'typed' : 'typed_failed' })
            if (put.ok) {
              try { sessionStorage.removeItem(BIRTH_KEY) } catch { /* none */ }
              const again = await tryOnce(undefined)
              if (again.ok) return again
            }
          }
        }
        const res = await tryOnce(b)
        if (res.ok && birth) { try { sessionStorage.setItem(BIRTH_KEY, JSON.stringify(birth)) } catch { /* none */ } }
        return res
      },
      stats: async () => { const r = await fetch('/api/taisui/stats'); return r.ok ? r.json() : null },
      login: (birth, next) => {
        if (next) { try { sessionStorage.setItem(NEXT_KEY, next) } catch { /* none */ } }
        if (birth) { try { sessionStorage.setItem(BIRTH_KEY, JSON.stringify(birth)) } catch { /* none */ } }
        if (refCode) { try { if (!localStorage.getItem(REFERRAL_KEY)) localStorage.setItem(REFERRAL_KEY, refCode) } catch { /* none */ } }
        leaveReturnMarker(refCode)
        leaveQiAsk()
        loginRef.current()
      },
      justLoggedIn: () => takeQiAsk(),
      takeNext: () => { try { const v = sessionStorage.getItem(NEXT_KEY); sessionStorage.removeItem(NEXT_KEY); return v === 'shop' || v === 'packet' ? v : null } catch { return null } },
      // revision 0.15: who is reading (level and login method), given up after 5 s so the page never waits on it
      me: async (): Promise<Me | null> => {
        const ctl = new AbortController(); const t = window.setTimeout(() => ctl.abort(), 5000)
        try { const r = await fetch('/api/taisui/me', { credentials: 'same-origin', signal: ctl.signal }); return r.ok ? ((await r.json()) as Me) : null } catch { return null } finally { window.clearTimeout(t) }
      },
      saveBirth: async (birth: Birth) => {
        const r = await postJson('/api/taisui/save-birth', { birth })
        if (r.ok) { try { sessionStorage.removeItem(BIRTH_KEY) } catch { /* none */ } }
        return r.ok
      },
      linkLineHref: `/api/auth/link/start/line?return_to=${encodeURIComponent(typeof window === 'undefined' ? '/taisui-2570' : `${window.location.pathname}${refCode ? `?ref=${encodeURIComponent(refCode)}` : ''}`)}`,
      proOffer,
      openPacket: async () => { if (!refCode) return null; const r = await postJson('/api/taisui/packet', { code: refCode }); return r.ok ? r.json() : null },
      sendPacket: async () => {
        const r = await fetch('/api/referral', { credentials: 'same-origin' })
        if (!r.ok) return null
        const j = (await r.json()) as { code?: string }
        return j.code ? { url: `${window.location.origin}/taisui-2570?ref=${encodeURIComponent(j.code)}&utm_source=packet&utm_medium=share` } : null
      },
      // The existing LINE OA reward (/api/v2/line-oa-claim): pays 100 QI once per member, after LINE confirms
      // the member is the OA's friend right now. Logged in with Google or an expired LINE token → nothing shown.
      claimOa: async (): Promise<OaClaim> => {
        const r = await fetch('/api/v2/line-oa-claim', { method: 'POST', credentials: 'same-origin' })
        return oaClaimFrom(r.status, await r.json().catch(() => null))
      },
      oaUrl: LINE_OA_URL,
      track: (event, params) => { trackEvent(event as AnalyticsEventName, params ?? {}) },
    })
    return stop
  }, [refCode, sender])

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: TAISUI_CSS + TAISUI_CSS_EXTRA }} />
      <div className="ts2570" ref={rootRef} dangerouslySetInnerHTML={{ __html: TAISUI_MARKUP }} />
    </>
  )
}
