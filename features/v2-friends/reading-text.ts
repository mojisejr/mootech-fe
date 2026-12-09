// features/v2-friends/reading-text.ts — ข้อความดวงเพื่อนจาก engine ก่อนถึงจอ (home v3 slice 26 · D1). PURE
//
// engine (reading-essence) ขึ้นต้นย่อหน้าด้วยป้ายตัวหนาแบบ markdown: "**ดิถี 庚 (ทอง) · แข็ง** <เนื้อ>"
// (bazi chapter-newdata-map blockToParagraph) ป้ายพวกนี้คือชิ้นส่วนของผังดวง — ก้านวัน ก้าน/กิ่งของเสา
//   · เพื่อนในแอป: ไม่เห็นผังดวงของกัน (เจ้าของ 2026-12-02) → server ตัดป้ายที่บอกผังดวงออก เหลือแค่เนื้อ (D1, เจ้าของ 2026-12-08)
//     slice 27 (เจ้าของ 2026-12-10): engine มีป้ายผังดวงที่เป็นภาษาไทยล้วนด้วย เช่น "**มะโรง×จอ**" → ตัดป้ายตัวหนา
//     ต้นย่อหน้าทุกป้าย และ ** ที่เหลือกลางประโยคเหลือแค่ตัวหนังสือ (ไม่มี ** ดิบ)
//   · เพื่อนที่กรอกเอง: ป้ายอยู่ครบ จอแสดงเป็นตัวหนา ไม่มี ** ดิบ
// ไม่แก้ engine และไม่ตัดเนื้อคำทำนาย — ตัดแค่ป้าย

/** ก้านฟ้า 10 + กิ่งดิน 12 — ป้ายที่มีอักษรพวกนี้ หรือคำว่า ดิถี คือป้ายที่บอกผังดวง */
const CHART_MARK = /ดิถี|[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]/

/** "**ป้าย**" ตามด้วยช่องว่าง (ไม่ข้ามบรรทัด) */
const BOLD_HEAD = /\*\*([^*\n]+)\*\*[ \t]*/g

/** ตัดป้ายตัวหนาที่บอกผังดวงออกจากข้อความหนึ่งก้อน · ป้ายอื่นคงไว้ */
export function withoutChartLabels(text: string): string {
  return text
    .replace(BOLD_HEAD, (whole, label: string) => (CHART_MARK.test(label) ? '' : whole))
    .replace(/[ \t]+\n/g, '\n')
    .trim()
}

/** ป้ายตัวหนาที่ขึ้นต้นบรรทัด/ย่อหน้า ("**ป้าย** เนื้อ") */
const LEAD_LABEL = /^[ \t]*\*\*[^*\n]+\*\*[ \t]*/gm

/** ฉบับเพื่อนในแอป (slice 27): ตัดป้ายผังดวงทุกที่ · ตัดป้ายตัวหนาต้นย่อหน้าทุกป้าย · ** ที่เหลือ → ตัวหนังสือธรรมดา
 *  ย่อหน้าที่มีแต่ป้าย → หายไปทั้งย่อหน้า (ไม่เหลือบรรทัดว่างซ้อน) */
export function withoutBoldLabels(text: string): string {
  return withoutChartLabels(text)
    .replace(LEAD_LABEL, '')
    .replace(/\*\*/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const clean = (v: unknown): unknown => (typeof v === 'string' ? withoutBoldLabels(v) : v)

/** ใจความดวงจาก engine → ฉบับเพื่อนในแอป: ตัดป้ายตัวหนาในทุกช่องข้อความ · รูปร่างอื่นคงเดิม (ไม่รู้จัก = ส่งต่อตามเดิม) */
export function readingForInAppFriend(reading: unknown): unknown {
  if (!reading || typeof reading !== 'object') return reading
  const r = { ...(reading as Record<string, unknown>) }
  if (r.prediction && typeof r.prediction === 'object') {
    const p = { ...(r.prediction as Record<string, unknown>) }
    for (const k of Object.keys(p)) p[k] = clean(p[k])
    r.prediction = p
  }
  if (Array.isArray(r.cautions)) r.cautions = r.cautions.map(clean)
  r.deity = clean(r.deity)
  if (r.luck && typeof r.luck === 'object') {
    const l = { ...(r.luck as Record<string, unknown>) }
    for (const k of Object.keys(l)) {
      const v = l[k]
      if (v && typeof v === 'object') {
        const one = { ...(v as Record<string, unknown>) }
        one.text = clean(one.text)
        one.label = clean(one.label)
        l[k] = one
      }
    }
    r.luck = l
  }
  return r
}

export type ProsePart = { text: string; bold: boolean }

/** "**ป้าย** เนื้อ" → ส่วน ๆ ให้จอแสดงตัวหนาเอง (ไม่ใช้ HTML จาก engine) · ** ที่ไม่ครบคู่คงเป็นข้อความธรรมดา */
export function proseParts(text: string): ProsePart[] {
  const out: ProsePart[] = []
  let last = 0
  const re = /\*\*([^*\n]+)\*\*/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const at = m.index
    if (at > last) out.push({ text: text.slice(last, at), bold: false })
    out.push({ text: m[1], bold: true })
    last = at + m[0].length
  }
  if (last < text.length) out.push({ text: text.slice(last), bold: false })
  return out
}
