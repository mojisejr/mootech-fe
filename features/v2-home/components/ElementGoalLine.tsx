// features/v2-home/components/ElementGoalLine.tsx — FOMO 01's five-element goal message on home (slice 7).
// Green, because it is a goal (team meeting 2026-11-24); opens the missions screen, where the five tiles show
// which element is still missing. See features/v2-home/fomo-goal.ts for when it shows.
import { MISSIONS_HREF, elementGoalPill, elementGoalText, type ElementGoal } from '../fomo-goal'
import { FomoStrip } from './FomoStrip'

export function ElementGoalLine({ goal }: { goal: ElementGoal }) {
  return <FomoStrip tone="goal" text={elementGoalText(goal)} pill={elementGoalPill(goal)} href={MISSIONS_HREF} testId="home-fomo-element" />
}

export default ElementGoalLine
