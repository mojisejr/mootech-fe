// features/v2-chat/answer-format.ts — the light markdown in a ถามซินแส answer, parsed for the answer card
// (CIEL mumate-home-v3-001 slice 22, design D chosen by the owner 2026-12-03). PURE.
//
// The engine's model writes `**bold**`, `* ` / `- ` / `1. ` lists and the odd `#` heading. The bubble used to print
// them raw. This turns them into blocks the card renders as React text — never as HTML, so nothing the model writes
// can become markup. While an answer streams, an unclosed `**` or a lone `*` is dropped instead of shown.

export type Inline = { text: string; bold?: boolean }
export type Block =
  | { type: "p"; lines: Inline[][] }
  | { type: "ul"; items: Inline[][] }
  /** `start` = the number written in front of the first item, so a list split by a blank line or a sub-list goes on counting */
  | { type: "ol"; items: Inline[][]; start: number }
  | { type: "h"; inl: Inline[] }

const LIST = /^\s*(?:[*\-•]|\d+[.)])\s+/
const ORDERED = /^\s*(\d{1,3})[.)]\s+/
const HEAD = /^\s*#{1,4}\s+/

/** `**bold**` → bold runs; a lone `*` and an unclosed trailing `**` (mid-stream) are dropped. */
export function inlines(s: string): Inline[] {
  const out: Inline[] = []
  const parts = s.split("**")
  const closed = parts.length % 2 === 1
  parts.forEach((t, i) => {
    const bold = i % 2 === 1 && (closed || i < parts.length - 1)
    // two passes and no lookbehind: WebKit before iOS 16.4 cannot compile one, and the whole chat page failed with it (slice 29)
    const clean = t.replace(/(^|\s)\*(?=\S)/g, "$1").replace(/(\S)\*(?=\s|$)/g, "$1")
    if (clean) out.push(bold ? { text: clean, bold: true } : { text: clean })
  })
  return out
}

export function parseAnswer(text: string): Block[] {
  const blocks: Block[] = []
  let para: Inline[][] = []
  let list: Extract<Block, { type: "ul" | "ol" }> | null = null
  const flushPara = () => {
    if (para.length) blocks.push({ type: "p", lines: para })
    para = []
  }
  const flushList = () => {
    if (list) blocks.push(list)
    list = null
  }
  for (const raw of (text ?? "").replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd()
    if (!line.trim()) { flushPara(); flushList(); continue }
    if (HEAD.test(line)) { flushPara(); flushList(); blocks.push({ type: "h", inl: inlines(line.replace(HEAD, "")) }); continue }
    if (LIST.test(line)) {
      flushPara()
      const n = ORDERED.exec(line)
      const type = n ? "ol" : "ul"
      if (!list || list.type !== type) { flushList(); list = n ? { type: "ol", items: [], start: Number(n[1]) } : { type: "ul", items: [] } }
      list.items.push(inlines(line.replace(LIST, "").trim()))
      continue
    }
    flushList()
    para.push(inlines(line.trim()))
  }
  flushPara()
  flushList()
  return blocks
}

/** "**ช่วงบ่าย:** 11:00 - 12:59 น." → { label: "ช่วงบ่าย", rest } — only when the item opens with a bold run ending in ":". */
export function labelled(item: Inline[]): { label: string; rest: Inline[] } | null {
  const [first, ...rest] = item
  if (!first?.bold || !/[:：]\s*$/.test(first.text)) return null
  return {
    label: first.text.replace(/[:：]\s*$/, ""),
    rest: rest.map((r, i) => (i === 0 ? { ...r, text: r.text.replace(/^\s+/, "") } : r)),
  }
}

/** a label this short sits in a chip; a longer one (a full date, say) becomes a bold line */
export const CHIP_LABEL_MAX = 16

/** a paragraph that is one bold run ending in ":" reads as a section heading */
export function sectionTitle(b: Block): string | null {
  if (b.type !== "p" || b.lines.length !== 1) return null
  const l = b.lines[0]
  if (l.length === 1 && l[0].bold && /[:：]\s*$/.test(l[0].text)) return l[0].text.replace(/[:：]\s*$/, "")
  return null
}

/** the opening paragraph is the answer's lead only when it is short; a long opener stays body text */
export const LEAD_MAX = 160
export function paragraphLength(b: Block): number {
  return b.type === "p" ? b.lines.flat().reduce((n, r) => n + r.text.length, 0) : 0
}

/** times such as "11:00 - 12:59 น." — kept whole so a line never breaks mid-number */
export const TIME_RE = /(\d{1,2}[:.]\d{2}(?:\s*[-–]\s*\d{1,2}[:.]\d{2})?(?:\s*น\.)?)/g
export function splitTimes(s: string): Array<{ text: string; time: boolean }> {
  return s.split(TIME_RE).filter((p) => p !== "").map((p) => ({ text: p, time: new RegExp(`^${TIME_RE.source}$`).test(p) }))
}
