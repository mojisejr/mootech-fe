// features/v2-home/components/CheckinStreakLine.tsx — FOMO 01 on home, the strip under the greeting (Home v3 slice 3).
// Figma FOMO page note 01 ("แถบใต้คำทักทาย"): the strip rotates its messages; slice 3 brings the check-in one,
// "เช็คอินมาแล้ว N วันติด อย่าให้ขาดวันนี้", laid out as the design's strip: the words, then the pill. A streak
// is a goal, so it is green (team meeting 2026-11-24: ส้ม = time-limited, ฟ้าอ่อน = connection, เขียว = goal).
// It shows only while the streak is alive and today is not yet checked in (features/v2-home/fomo-qi.ts) and
// opens the check-in screen. Slice 4 adds the free-siamsi message, in orange, to this same strip.
import { CHECKIN_HREF, streakPill, streakText } from '../fomo-qi'
import { FomoStrip } from './FomoStrip'

export function CheckinStreakLine({ streak }: { streak: number }) {
  return <FomoStrip tone="goal" text={streakText(streak)} pill={streakPill} href={CHECKIN_HREF} testId="home-fomo-checkin" />
}

export default CheckinStreakLine
