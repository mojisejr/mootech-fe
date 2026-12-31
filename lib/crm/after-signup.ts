// lib/crm/after-signup.ts — a member has just been created: tell the team. Never throws; the sign-up answer does not
// wait for it. Where they came from is kept later, once they accept the policy (keepFirstSource in ./member-trace).
import { releaseOpen } from '@/lib/release/parts'
import { sendSignupNotice, signupLine } from './signup-notice'

export async function afterSignup(m: { userId: string; name: string; provider: string }, deps: { send?: typeof sendSignupNotice; now?: Date } = {}): Promise<void> {
  try {
    if (releaseOpen('signupNotice', m.userId)) await (deps.send ?? sendSignupNotice)(signupLine(m, deps.now ?? new Date()))
  } catch (e) {
    console.warn('[after-signup] failed', e instanceof Error ? e.name : 'unknown error')
  }
}
