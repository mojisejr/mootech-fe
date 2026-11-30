// features/v2-home/fomo-goal.ts — FOMO 01's five-element goal message (Home v3 slice 7). PURE
// Figma FOMO page note 01 lists it among the strip's messages: "อีกแค่ 1 ธาตุก็ครบ 5 รับ 1,000 QI".
// The data is the missions board's goal (/api/missions goals.element, which the missions screen draws as five
// tiles): friends who signed up through the member's invite, each counted by their own element; the engine
// pays the bonus (wuxing_matrix) once at five. The owner settled it (2026-11-30, plan rev 0.9): shown while
// 1 to 4 are collected and the bonus is not received, naming the element when only one is missing, green, and
// opening the missions screen. An unreadable or malformed board shows nothing.
import type { MissionGoals } from '@/features/v2-qi/qi-model'

export const MISSIONS_HREF = '/v2/qi/missions'

const ELEMENT_TH: Record<string, string> = { wood: 'ไม้', metal: 'ทอง', fire: 'ไฟ', earth: 'ดิน', water: 'น้ำ' }

export type ElementGoal = { missing: number; missingNames: string[]; bonusQi: number }

export function elementGoal(goals: Partial<MissionGoals> | null | undefined, received = false): ElementGoal | null {
  const g = goals?.element
  if (!g || received) return null
  const { target, collected, bonusQi, elements } = g
  if (![target, collected, bonusQi].every((n) => typeof n === 'number' && Number.isFinite(n)) || !Array.isArray(elements)) return null
  if (collected < 1 || collected >= target || bonusQi <= 0) return null
  const missingNames = elements.filter((e) => e && !e.collected).map((e) => ELEMENT_TH[e.key]).filter(Boolean)
  return { missing: target - collected, missingNames, bonusQi }
}

/** owner-accepted wording (2026-11-30) */
export function elementGoalText(g: ElementGoal): string {
  return g.missing === 1 && g.missingNames.length === 1 ? `ขาดอีกแค่ธาตุ${g.missingNames[0]} ก็ครบ 5` : `อีกแค่ ${g.missing} ธาตุก็ครบ 5`
}
export const elementGoalPill = (g: ElementGoal) => `รับ ${g.bonusQi.toLocaleString('th-TH')} QI`
