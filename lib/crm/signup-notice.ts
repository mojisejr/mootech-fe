// lib/crm/signup-notice.ts — one line in the business team's Discord room for each new member (owner, 2026-12-31: at
// once, for everyone, with the name). Needs both: SIGNUP_DISCORD_WEBHOOK (the room) and the part signupNotice open
// (SIGNUP_NOTICE_OPEN), so a webhook on the server never starts the messages by itself. The caller does not wait for it.
import type { FirstSource } from './first-source'

const SOCIAL: Record<string, string> = { line: 'LINE', google: 'Google', facebook: 'Facebook', twitter: 'X' }

/** Display names are the member's own text: no markdown, no mention, no link, and never an email or phone as a name. */
export function safeName(raw: string): string {
  const s = raw.replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!s) return 'ไม่มีชื่อ'
  if (/@.+\./.test(s) || /\d{6,}/.test(s.replace(/[\s\-().+]/g, '')) || /https?:|discord\.gg/i.test(s)) return 'ไม่แสดงชื่อ'
  const cut = Array.from(s).slice(0, 40).join('')
  return cut.replace(/([\\*_~`|>[\]()#<@:])/g, '\\$1')
}

export function signupLine(m: { name: string; provider: string; source: FirstSource | null }, now: Date): string {
  const at = now.toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false })
  const from = m.source?.source ? [m.source.source, m.source.medium, m.source.campaign].filter(Boolean).join(' / ') : m.source?.referrer
  return `🌱 สมัครใหม่ **${safeName(m.name)}** · ${SOCIAL[m.provider.toLowerCase()] ?? 'อื่นๆ'}${from ? ` · มาจาก ${from.replace(/_/g, '\\_')}` : ''} · ${at} น.`
}

export function webhookOf(env: Partial<Record<string, string>> = process.env): string | null {
  const raw = env.SIGNUP_DISCORD_WEBHOOK?.trim()
  if (!raw) return null
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && /^((ptb|canary)\.)?discord(app)?\.com$/.test(u.hostname) && u.pathname.startsWith('/api/webhooks/') ? raw : null
  } catch {
    return null
  }
}

/** Sends once, waits out one rate limit of up to 10 seconds, never throws and never logs the address. */
export async function sendSignupNotice(content: string, url: string | null = webhookOf(), send: typeof fetch = fetch): Promise<boolean> {
  if (!url) return false
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await send(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(5000),
      })
      if (r.ok) return true
      if (r.status !== 429 || attempt) { console.warn(`[signup-notice] Discord answered ${r.status}`); return false }
      const wait = Number(r.headers.get('retry-after'))
      await new Promise((done) => setTimeout(done, Math.min(Number.isFinite(wait) ? wait * 1000 : 2000, 10_000)))
    } catch (e) {
      console.warn('[signup-notice] not sent', e instanceof Error ? e.name : 'unknown error')
      return false
    }
  }
  return false
}
