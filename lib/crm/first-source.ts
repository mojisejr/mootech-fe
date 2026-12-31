// lib/crm/first-source.ts — where a visitor first came from, kept in one httpOnly cookie until they sign up.
// The values come from a link anyone can write, so they are cut down to a small alphabet and length before use. PURE.
export const FIRST_SOURCE_COOKIE = 'mumate-src'
export const FIRST_SOURCE_DAYS = 30

export type FirstSource = { source: string | null; medium: string | null; campaign: string | null; referrer: string | null }

/** a-z 0-9 . _ - only, 40 characters; anything else is dropped. An email or a phone number can not pass whole. */
export function cleanTag(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim().toLowerCase().replace(/\s+/g, '-')
  return /^[a-z0-9._-]{1,40}$/.test(s) && !/\d{7,}/.test(s) ? s : null
}

/** The site that sent them. Our own pages, and the sign-in pages a visitor passes through, are not where they came from. */
const NOT_A_SOURCE = /(^|\.)(mumate\.co|access\.line\.me|liff\.line\.me|accounts\.google\.com|localhost)$/
export function cleanReferrer(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null
  try {
    const host = new URL(v).hostname.toLowerCase().replace(/^www\./, '')
    return host.length > 60 || !/^[a-z0-9.-]+$/.test(host) || NOT_A_SOURCE.test(host) ? null : host
  } catch {
    return null
  }
}

/** From a landing URL's query and its referrer; null when neither says anything. */
export function firstSourceOf(q: { utm_source?: unknown; utm_medium?: unknown; utm_campaign?: unknown; referrer?: unknown }): FirstSource | null {
  const source = cleanTag(q.utm_source)
  const referrer = cleanReferrer(q.referrer)
  if (!source && !referrer) return null
  return { source, medium: source ? cleanTag(q.utm_medium) : null, campaign: source ? cleanTag(q.utm_campaign) : null, referrer }
}

export const encodeFirstSource = (s: FirstSource): string => encodeURIComponent([s.source, s.medium, s.campaign, s.referrer].map((x) => x ?? '').join('|'))

/** The cookie is the visitor's own to edit, so it is read through the same rules it was written with. */
export function decodeFirstSource(raw: string | undefined): FirstSource | null {
  if (!raw) return null
  let text = raw
  try { text = decodeURIComponent(raw) } catch { return null }
  const [utm_source, utm_medium, utm_campaign, host] = text.split('|')
  return firstSourceOf({ utm_source, utm_medium, utm_campaign, referrer: host ? `https://${host}` : null })
}
