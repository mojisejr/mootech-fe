// lib/push/allowed.ts — may this member be sent any push at all? (CIEL mumate-home-v3-001 slice 31, part 4)
//
// Every push the app sends (the yam reminders, the Manifest morning push, the morning fortune, the good-day and
// caution-day pushes, the self-test) reads the member's devices through PushRepo.loadSubscriptions, so this one
// check covers them all. A member gets none when:
//   - their account is deleted or waiting to be (the engine's bazi_account_deletion, pending or purged), or
//   - they turned off "เปิดการแจ้งเตือนทั้งหมด" or "แจ้งเตือนในแอป (Push)" in the notification settings. That choice is
//     kept on the server as a consent row of kind NOTIFICATIONS_ALL_KIND (bazi_consent, insert-only, the latest wins;
//     no row = on). Before this slice it lived only in the phone's localStorage, and the server never read it.
import { sql } from 'drizzle-orm'
import { NOTIFICATIONS_ALL_KIND } from './notifications-all'

/** SQL: true when pushes may go to `userId`. */
export const pushAllowedSql = (userId: unknown) => sql`(
  NOT EXISTS (SELECT 1 FROM bazi_account_deletion ad WHERE ad.anon_id = ${userId} AND ad.status IN ('pending', 'purged'))
  AND COALESCE((SELECT bc.accepted FROM bazi_consent bc
                 WHERE bc.anon_id = ${userId} AND bc.kind = ${NOTIFICATIONS_ALL_KIND}
                 ORDER BY bc.created_at DESC LIMIT 1), true)
)`
