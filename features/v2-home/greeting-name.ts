// features/v2-home/greeting-name.ts — how home sizes "สวัสดีคุณ<name>" (Home v3 slice 3). PURE
// The owner moved "สวัสดีคุณ" off the tools row and into the name line, as Figma writes it ("สวัสดีคุณมิลา"),
// because on a phone the tools row squeezed the label (2026-11-30, option ก). The name still never truncates
// (ฟีม 2026-07-26). A long name steps down in size so it fits one line as often as possible; when it still does
// not fit, the whole name moves to the next line instead of breaking mid-name.

// Thai marks that sit above or below a letter and take no width of their own
const MARK = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/

/** the name's width in letter columns, so a Thai name with many marks is not counted as long */
export function nameColumns(name: string): number {
  return Array.from(name.trim()).filter((c) => !MARK.test(c)).length
}

/** 24 px for most names, 20 px from 13 columns, 18 px from 21 columns — each the size at 414 px and wider.
 *  Slice 25 (owner, design D, 2026-12-07): below that the size follows the screen width, down to 20 / 18 / 16 px,
 *  so the header gives the fortune card room on a narrow phone. */
export function greetingNameClass(name: string): string {
  const n = nameColumns(name)
  if (n <= 12) return 'text-[length:clamp(20px,5.8vw,24px)] leading-8'
  if (n <= 20) return 'text-[length:clamp(18px,4.85vw,20px)] leading-7'
  return 'text-[length:clamp(16px,4.37vw,18px)] leading-[26px]'
}
