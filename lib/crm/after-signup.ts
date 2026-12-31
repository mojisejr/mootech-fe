// lib/crm/after-signup.ts — what happens once for a member who has just been created: keep where they came from, tell
// the team. Both are behind their own part. Never throws; the sign-up answer does not wait for it.
import { analyticsAllowed } from '@/lib/analytics/consent'
import { releaseOpen } from '@/lib/release/parts'
import { decodeFirstSource, FIRST_SOURCE_COOKIE } from './first-source'
import { saveFirstSource } from './member-trace'
import { sendSignupNotice, signupLine } from './signup-notice'

export async function afterSignup(
  m: { userId: string; name: string; provider: string },
  req: { cookies: Partial<Record<string, string>>; headers: { cookie?: string } },
  deps: { save?: typeof saveFirstSource; send?: typeof sendSignupNotice; now?: Date } = {},
): Promise<void> {
  try {
    const trace = releaseOpen('memberTrace', m.userId) && analyticsAllowed(req.headers.cookie ?? '')
    const source = trace ? decodeFirstSource(req.cookies[FIRST_SOURCE_COOKIE]) : null
    await Promise.all([
      source ? (deps.save ?? saveFirstSource)(m.userId, source) : null,
      releaseOpen('signupNotice', m.userId) ? (deps.send ?? sendSignupNotice)(signupLine({ ...m, source }, deps.now ?? new Date())) : null,
    ])
  } catch (e) {
    console.warn('[after-signup] failed', e instanceof Error ? e.name : 'unknown error')
  }
}
