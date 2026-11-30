// features/v2-home/components/SiamsiFreeLine.tsx — FOMO 01's main message on home (Home v3 slice 4).
// Figma fomo-01: "เซียมซีฟรีของวันนี้ยังไม่ได้เสี่ยง" with the pill "หมดเที่ยงคืน", in orange because it is
// time-limited (team meeting 2026-11-24). Opens เซียมซีโป๊ยเซียน. Shown only while a FREE member's daily free
// use is unspent (features/v2-home/fomo-free.ts), ahead of the green check-in message.
import { SIAMSI_HREF, siamsiPill, siamsiText } from '../fomo-free'
import { FomoStrip } from './FomoStrip'

export function SiamsiFreeLine() {
  return <FomoStrip tone="time" text={siamsiText} pill={siamsiPill} href={SIAMSI_HREF} testId="home-fomo-siamsi" />
}

export default SiamsiFreeLine
