// features/v2-home/fortune-colors.ts — the two colour rows on home's fortune card (Home v3 slice 2). PURE
// Figma "Mumate app V3" 55755:1014 lucky-colors: "สีมงคลวันนี้" | "สีตามพื้นดวง"
//
// • สีมงคลวันนี้ = the day's colours from the almanac (the SAME `colors` the calendar's day page shows in
//   ทิศ สีมงคล). They are the same for everyone, so /api/v2/day-colors serves them from the shared almanac
//   cache. Each Thai name gets its swatch from the calendar's own table (COLOR_STYLE), read only.
// • สีตามพื้นดวง = the member's favourable elements (engine life-path favorableElementsTh, the field
//   ดวงของฉัน reads) painted with ดวงของฉัน's own hexes. Those hexes live in a local const inside
//   DestinyScreen.tsx; home must not change that page, so the table is repeated here and a test reads
//   DestinyScreen's source to prove the two still agree.
import { COLOR_STYLE } from '@/features/v2-calendar/components/day-detail/color-style'

export type ColorChip = { name: string; hex: string; border?: string }

/** ดวงของฉัน's LUCKY_HEX_TH (engine READING_COLORS), keyed by the Thai element name. */
export const CHART_HEX_TH: Record<string, string> = {
  ไม้: '#388659',
  ไฟ: '#CB2C2A',
  ดิน: '#F19953',
  ทอง: '#5A5A5A',
  น้ำ: '#1455A4',
}

/** The word under each chart swatch. ดวงของฉัน shows swatches only, so there is no name there to follow: these
 *  are the calendar's own colour words (COLOR_STYLE), except "เขียวเข้ม", which the design shows for wood.
 *  The owner accepted them on 2026-11-30. */
export const CHART_NAME_TH: Record<string, string> = {
  ไม้: 'เขียวเข้ม',
  ไฟ: 'แดง',
  ดิน: 'ส้ม',
  ทอง: 'เทา',
  น้ำ: 'น้ำเงิน',
}

/** favourable elements → chips, in the engine's order; unknown or repeated elements are dropped. */
export function chartChips(elements: readonly string[] | null | undefined): ColorChip[] {
  const out: ColorChip[] = []
  for (const el of elements ?? []) {
    const hex = CHART_HEX_TH[el]
    if (!hex || out.some((c) => c.hex === hex)) continue
    out.push({ name: CHART_NAME_TH[el], hex })
  }
  return out
}

/** the almanac's `[{element, colors: 'เขียว ฟ้า'}]` → one chip per distinct colour name. A name the
 *  calendar's table does not know still shows, on a neutral swatch, rather than being dropped. */
export function dayChips(colors: readonly { element?: string; colors?: string }[] | null | undefined): ColorChip[] {
  const out: ColorChip[] = []
  for (const c of colors ?? []) {
    for (const name of (c?.colors ?? '').split(/\s+/).map((w) => w.trim()).filter(Boolean)) {
      if (out.some((x) => x.name === name)) continue
      const style = COLOR_STYLE[name]
      out.push(style ? { name, hex: style.bg, border: style.border } : { name, hex: '#EDEFF2' })
    }
  }
  return out
}
