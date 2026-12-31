// Renders nothing. On the first page of a visit, tells the server which link or site brought this visitor
// (pages/api/v2/first-source). Asks only when there is something to say, and never for a member already signed in.
import { useEffect } from 'react'
import { cleanReferrer, cleanTag } from '@/lib/crm/first-source'

export default function FirstSource() {
  useEffect(() => {
    if (document.cookie.includes('mumate-aid=')) return
    const q = new URLSearchParams(window.location.search)
    const body = { utm_source: q.get('utm_source'), utm_medium: q.get('utm_medium'), utm_campaign: q.get('utm_campaign'), referrer: document.referrer }
    if (!cleanTag(body.utm_source) && !cleanReferrer(body.referrer)) return
    fetch('/api/v2/first-source', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => {})
  }, [])
  return null
}
