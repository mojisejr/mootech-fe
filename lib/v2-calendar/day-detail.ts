// lib/v2-calendar/day-detail.ts — the day-detail BFF mapper (goo lane). Trims the ~2.3MB man-vs-day +
// almanac reply down to only what the day screen renders. EVERY field traces back to a raw upstream field —
// the pipe invents nothing (gates carry no good/bad level — ตำราไม่มี, ส่งดิบ; colors stay Thai names, no hex).
//
// TWO upstreams: man-vs-day(day) embeds only 9 almanac keys; deity · spirits(8เทพ) · thaiLunar(วันพระ) ·
// dayPillar/monthPillar/yearPillar(ธาตุ) come from a SECOND almanac fetch (the rich month day-object). Bong's
// field map is followed exactly.
import { parseApiGrade } from '@/lib/v2/api-grade'
import { universalOf, type Universal } from './universal'

export type DayDetailArea = { key: string; label: string; percent: number | null; grade: string | null; isStrength: boolean; lines: string[] }
export type DayDetailPillar = { stem: string; branch: string; ganzhi: string; element: string }
export type DayDetailYam = { id: string; window: string; label: string }
export type DayDetailSpirit = { name: string; keywords: string[] }
export type DayDetailGate = { name: string; direction: string; meaning: string; keywords: string[]; deity?: string }
// ดวงประจำปี/เดือน (奇門 คี้มึ้ง) จากเอกสารซินแส — ทิศโชคลาภ/ทิศร้าย/เทพ/คี้มึ้ง + ตาราง 8 ประตู
export type DayDetailQimen = { pillar: string; caishenDir: string; badDir: string; deity: string; kimeng: string; gates: DayDetailGate[] }
export type DayDetailColor = { element: string; colors: string }
export type DayDetailStar = { name: string; polarity: string; activity: string }
// กิจกรรมพิเศษแนะนำ (Calendar#3) — ***ไม่ใช่ฤกษ์ยาม*** ใช้ร่วม % วันดีกับดวง; โหมด Advance เท่านั้น
export type DayDetailActivity = { key: string; title: string; dayLabel: string; desc: string }

export type DayDetail = {
  date: string
  dayGanzhi: string
  monthGanzhi: string // เสาเดือนเต็ม (干支) — โชว์คู่วัน/ปี บนการ์ดคะแนน (ซินแสนุ้ย 2026-09-14, รูป 8b)
  yearGanzhi: string // เสาปีเต็ม (干支)
  overallPercent: number | null
  grade: string | null // bazi pass-through (ApiGrade|null), never re-derived
  verdict: string
  dayClash: boolean // วันชงดิถี (地支相冲) — flag แยกจาก % (ที่เฉลี่ยกลบวันชงได้); โชว์ชิปเตือน
  universal: Universal | null // คะแนนสากล (คุณภาพวัน ไม่ขึ้นกับดวง) — almanac · ฟรีเห็นได้ (Kittipon 2026-10-20)
  summary: string // summaryHeadline
  suitable: string[] // summaryItems key=best — a LIST (the UI does .slice().map(); a bare string crashes it)
  avoid: string[] // summaryItems key=worst — a LIST
  insight: string // elementRelation.summaryTh
  compatAreas: DayDetailArea[] // facets[]
  advice: string[] // the main facet's lines[].text
  yams: DayDetailYam[] // almanac.luckyHours
  dithi: { officer: string; officerDesc: string; jianchu: string; huangdao: string } // officer + officerDesc + jianchu + 黃道(รหัส B)
  luckyDirection: string // ทิศมงคล — RAW from man-vs-day (lucky_dir almanac column, real ตำรา data, NOT a
  // ranking of the 8 gates). A chip alongside dithi.officer; the 財 chip is cut (bazi's 8 gates have no 財).
  dayDeity: string // almanac.deity  ①
  spirits: DayDetailSpirit[] // almanac.spirits (8 เทพ)  ①
  wanPhra: { isWanPhra: boolean; label: string } // almanac.thaiLunar  ①
  solarTerm: { nameTh: string; time: string; isMonthChange: boolean } | null // วันเปลี่ยนสารท (節/氣) — ป้ายบนการ์ด (รูป 8c)
  dayPillars: { day: DayDetailPillar | null; month: DayDetailPillar | null; year: DayDetailPillar | null } // ①
  ownerPillars: Record<string, unknown> // person.fourPillars (raw block: year/month/day/hour)
  gates: DayDetailGate[] // raw — no good/bad level (ตำราไม่มี)
  patrons: string[] // กุ๊ยนั้ง 貴人 — almanac.patrons[].zodiac ("คนเกิดปีวอก") ดิบ · gafiw 2026-09-07 ขอโชว์ในโหมดแอดวานซ์
  colors: DayDetailColor[] // raw Thai names — no hex (งานดีไซน์)
  specialDays: DayDetailStar[] // almanac.dayStars — วันมงคล + วันพิเศษ (ความรัก/ลาภสวรรค์/หมอเทพ/ฟ้าอภัย)
  badDirection: string // almanac.dayDirections.bad — ทิศร้าย (เลี่ยง)
  yearFortune: DayDetailQimen | null // ดวงประจำปี (คี้มึ้ง) — almanac.yearInfo · โชว์การ์ด "ดวงประจำปี/เดือน" (แอดวานซ์)
  monthFortune: DayDetailQimen | null // ดวงประจำเดือน — almanac.monthInfo
  shirtColors: { navin: string; colors: string[] } | null // สีเสื้อประจำวัน — almanac.shirtColors (納音 + โทนสี)
  recommendedActivities: DayDetailActivity[] // กิจกรรมพิเศษแนะนำ (Calendar#3) — advance-only, ***ไม่ใช่ฤกษ์ยาม***
}

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d)
const num = (v: unknown): number | null => (typeof v === 'number' && !Number.isNaN(v) ? v : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const byKey = (items: unknown[], key: string): string =>
  str((items.find((x) => (x as { key?: unknown }).key === key) as { text?: unknown } | undefined)?.text)

// The summaryItems best/worst text is a "/"-delimited list of activities ("อยู่กับเพื่อน / พี่น้อง / คู่ครอง").
// The UI (calendar.tsx → DailyFortuneCard Column) does .slice(0,2).map() — it needs an ARRAY. So the ADAPTER
// splits it into the list, not the screen. Empty text → [] (Column has its own empty-guard). Never a bare
// string: `"…".slice(0,2)` = first two CHARS, then .map() → TypeError on render.
const splitList = (text: string): string[] =>
  text.split(/\s*\/\s*/).map((s) => s.trim()).filter((s) => s !== '')

function pillar(v: unknown): DayDetailPillar | null {
  const p = v as { stem?: unknown; branch?: unknown; ganzhi?: unknown; element?: unknown } | null
  if (!p || typeof p.ganzhi !== 'string') return null
  return { stem: str(p.stem), branch: str(p.branch), ganzhi: p.ganzhi, element: str(p.element) }
}

// ดวงประจำปี/เดือน (奇門 คี้มึ้ง): map almanac.yearInfo/monthInfo → DayDetailQimen. null เมื่อไม่มีข้อมูลจริง
// (ทิศร้าย = asuraDir/อสูร engine คำนวณเอง; caishen/deity/kimeng/gates มาจากคี้มึ้งเอกสารซินแส)
function qimenInfo(v: unknown): DayDetailQimen | null {
  const q = v as { pillar?: unknown; caishenDir?: unknown; asuraDir?: unknown; deity?: unknown; kimeng?: unknown; gates?: unknown } | null
  if (!q) return null
  const gates = arr(q.gates).map((g) => {
    const gg = g as { name?: unknown; direction?: unknown; meaning?: unknown; keywords?: unknown; deity?: unknown }
    return { name: str(gg.name), direction: str(gg.direction), meaning: str(gg.meaning), keywords: arr(gg.keywords).map((k) => str(k)), deity: str(gg.deity) }
  })
  const pillar = str(q.pillar), caishenDir = str(q.caishenDir), badDir = str(q.asuraDir), deity = str(q.deity), kimeng = str(q.kimeng)
  // ไม่มีข้อมูลที่ควรโชว์เลย → null (การ์ดซ่อนไป ตาม rule 4)
  if (gates.length === 0 && !caishenDir && !deity && !kimeng && !pillar) return null
  return { pillar, caishenDir, badDir, deity, kimeng, gates }
}

/** map raw man-vs-day(day) + the rich almanac day-object → the lean DayDetail the screen needs. */
export function mapDayDetail(mvd: unknown, almanacDay: unknown): DayDetail {
  const m = (mvd ?? {}) as Record<string, unknown>
  const a = (almanacDay ?? {}) as Record<string, unknown>
  const facets = arr(m.facets)
  const summaryItems = arr(m.summaryItems)
  const mainFacet = (facets.find((f) => (f as { isMain?: unknown }).isMain) ?? facets[0] ?? {}) as {
    lines?: unknown
  }
  const er = (m.elementRelation ?? {}) as { summaryTh?: unknown }
  const tl = (a.thaiLunar ?? {}) as { isWanPhra?: unknown; label?: unknown }
  const jc = (a.jianchu ?? {}) as { name?: unknown; meaning?: unknown }
  const hd = (a.huangdao ?? {}) as { god?: unknown; meaning?: unknown; good?: unknown }

  return {
    date: str(m.date),
    dayGanzhi: str(m.dayGanzhi),
    // เสาเดือน/ปีเต็ม (干支) จาก almanac (แหล่งเดียวกับ dayPillars) — โชว์คู่วันบนการ์ดคะแนน (รูป 8b)
    monthGanzhi: str((a.monthPillar as { ganzhi?: unknown } | undefined)?.ganzhi),
    yearGanzhi: str((a.yearPillar as { ganzhi?: unknown } | undefined)?.ganzhi),
    overallPercent: num(m.overallPercent),
    grade: parseApiGrade(m.grade), // F1 (ตู๋ #178): validate 13, null→null, นอกลิสต์ throw (loud)
    verdict: str(m.verdict),
    dayClash: m.dayClash === true,
    universal: universalOf(a),
    summary: str(m.summaryHeadline) || str(m.summary),
    suitable: splitList(byKey(summaryItems, 'best')),
    avoid: splitList(byKey(summaryItems, 'worst')),
    insight: str(er.summaryTh),
    // ทุก facet มี lines[] ของตัวเองจาก engine (man-vs-day) — เดิมดึงเฉพาะ main facet มาเป็น advice แล้วทิ้งที่เหลือ.
    // ฟีม สไลด์ 4 (2026-09-10): หัวข้ออื่นก็ต้องมีคำอธิบายเหมือนกัน → เก็บ lines ต่อ facet ไว้ให้การ์ดย่อ/ขยายรายด้าน.
    // จุดแข็ง = ด้านที่ "คะแนนสูงสุด" (ผู้ใช้ 2026-09-12): เดิมผูกกับ isMain ของ engine = ด้านหลัก/คู่ครอง
    // ตายตัว จึงไปเกาะแถว 50% ทั้งที่อีกแถว 95% — ป้าย "จุดแข็ง" ต้องหมายถึงด้านที่แรงที่สุด. mark แถวแรกที่ถึง max.
    // (isMain ยังใช้เลือก advice = mainFacet ด้านบน ไม่กระทบ)
    // ด้านที่ไม่มีคะแนน (คนที่ไม่ทราบเวลาเกิด ไม่มีเสายาม → ด้านบ้าน percent null, grade "-") ไม่แสดง:
    // คะแนนไม่มีจริง และ "-" ไม่ใช่เกรด ถ้าส่งเข้า parseApiGrade จะ throw ทั้งหน้ารายละเอียดวัน (พบ 2026-12-29)
    compatAreas: (() => {
      const scored = facets.filter((f) => num((f as { percent?: unknown }).percent) !== null)
      const pct = scored.map((f) => num((f as { percent?: unknown }).percent))
      const maxPct = pct.reduce<number | null>((mx, p) => (p !== null && (mx === null || p > mx) ? p : mx), null)
      const strengthIdx = maxPct === null ? -1 : pct.findIndex((p) => p === maxPct)
      return scored.map((f, i) => {
        const fa = f as { key?: unknown; label?: unknown; percent?: unknown; grade?: unknown; lines?: unknown }
        return {
          key: str(fa.key),
          label: str(fa.label),
          percent: num(fa.percent),
          grade: parseApiGrade(fa.grade),
          isStrength: i === strengthIdx,
          lines: arr(fa.lines).map((l) => str((l as { text?: unknown }).text)).filter((t) => t !== ''),
        }
      })
    })(),
    advice: arr(mainFacet.lines)
      .map((l) => str((l as { text?: unknown }).text))
      .filter((t) => t !== ''),
    yams: arr(a.luckyHours ?? (m.almanac as { luckyHours?: unknown } | undefined)?.luckyHours).map((y) => {
      const yy = y as { code?: unknown; range?: unknown; god?: unknown; meaning?: unknown }
      // ผู้ใช้ 2026-09-12 ("เอาแต่คำแปล · ตัดคำจีน"): label เหลือแต่ "ความหมายไทย" — ตัดชื่อสำเนียงจีน (god:
      // กิ่งก่าย/เทียนเต๊า/แซเล้ง ฯลฯ) ออก. fallback เป็น god เฉพาะกรณี meaning ว่าง (ยังต้องมีอะไรให้อ่าน)
      return { id: str(yy.code), window: str(yy.range), label: str(yy.meaning) || str(yy.god) }
    }),
    // jianchu = ความหมายไทยล้วน — ตัด jc.name (ชื่อ 建除 สำเนียงแต้จิ๋ว เช่น "เตีย/เกี๋ยง" = คำจีนทับศัพท์)
    // ออกตามที่ผู้ใช้สั่ง 2026-09-12 ("ตัดคำจีน"): bullet "วันนี้มีความหมาย" เหลือแต่ความหมาย ไม่มีคำอ่านจีน
    // huangdao (黃道 รหัส B) = ความหมายไทยล้วน เช่น "ก้าวหน้ารุ่งเรือง" — คำนวณได้ทุกวัน (เอาแต่คำแปล ตัดชื่อสำเนียงจีน hd.god เหมือน yams)
    dithi: { officer: str(a.officer), officerDesc: str(a.officerDesc), jianchu: str(jc.meaning), huangdao: str(hd.meaning) },
    // ทิศมงคล ดิบ — man-vs-day ก่อน, ไม่มีค่อยเอาจาก almanac day (2026-09-07: man-vs-day ส่งว่างมา ทำให้ chip+เข็มทิศหายทั้งจอ)
    luckyDirection: str(m.luckyDirection) || str(a.luckyDirection),
    dayDeity: str(a.deity),
    spirits: arr(a.spirits).map((s) => {
      const ss = s as { name?: unknown; keywords?: unknown }
      return { name: str(ss.name), keywords: arr(ss.keywords).map((k) => str(k)) }
    }),
    wanPhra: { isWanPhra: tl.isWanPhra === true, label: str(tl.label) },
    // วันเปลี่ยนสารท (節/氣) จาก almanac.solarTerm — ป้ายบนการ์ดคะแนน (รูป 8c). null = ไม่ใช่วันสารท
    solarTerm: (() => {
      const s = a.solarTerm as { nameTh?: unknown; name?: unknown; time?: unknown; isMonthChange?: unknown } | null | undefined
      if (!s || typeof s !== 'object') return null
      const nameTh = str(s.nameTh) || str(s.name)
      if (!nameTh) return null
      return { nameTh, time: str(s.time), isMonthChange: s.isMonthChange === true }
    })(),
    dayPillars: { day: pillar(a.dayPillar), month: pillar(a.monthPillar), year: pillar(a.yearPillar) },
    ownerPillars: ((m.person ?? {}) as { fourPillars?: unknown }).fourPillars as Record<string, unknown> ?? {},
    gates: arr(a.gates).map((g) => {
      const gg = g as { name?: unknown; direction?: unknown; meaning?: unknown; keywords?: unknown; deity?: unknown }
      return { name: str(gg.name), direction: str(gg.direction), meaning: str(gg.meaning), keywords: arr(gg.keywords).map((k) => str(k)), deity: str(gg.deity) }
    }),
    patrons: arr(a.patrons).map((p) => str((p as { zodiac?: unknown }).zodiac)).filter((z) => z !== ''),
    colors: arr(a.colors).map((c) => {
      const cc = c as { element?: unknown; colors?: unknown }
      return { element: str(cc.element), colors: str(cc.colors) }
    }),
    // วันมงคล/วันพิเศษ + ทิศร้าย — a (almanac day) ก่อน, ไม่มีค่อยเอาจาก man-vs-day almanac
    specialDays: arr(a.dayStars ?? (m.almanac as { dayStars?: unknown } | undefined)?.dayStars).map((s) => {
      const ss = s as { name?: unknown; polarity?: unknown; activity?: unknown }
      return { name: str(ss.name), polarity: str(ss.polarity), activity: str(ss.activity) }
    }),
    badDirection: str(
      (a.dayDirections as { bad?: unknown } | undefined)?.bad ??
        ((m.almanac as { dayDirections?: { bad?: unknown } } | undefined)?.dayDirections?.bad),
    ),
    // ดวงประจำปี/เดือน (คี้มึ้ง) — a (almanac day) ก่อน, ไม่มีค่อยเอาจาก man-vs-day almanac
    yearFortune: qimenInfo(a.yearInfo ?? (m.almanac as { yearInfo?: unknown } | undefined)?.yearInfo),
    monthFortune: qimenInfo(a.monthInfo ?? (m.almanac as { monthInfo?: unknown } | undefined)?.monthInfo),
    // สีเสื้อประจำวัน (納音 + โทนสี) — a (almanac day) ก่อน, ไม่มีค่อยเอาจาก man-vs-day almanac
    shirtColors: (() => {
      const s = (a.shirtColors ?? (m.almanac as { shirtColors?: unknown } | undefined)?.shirtColors) as
        | { navin?: unknown; colors?: unknown }
        | null
        | undefined
      if (!s || typeof s !== 'object') return null
      const colors = arr(s.colors).map((c) => str(c)).filter((c) => c !== '')
      const navin = str(s.navin)
      return navin || colors.length ? { navin, colors } : null
    })(),
    // กิจกรรมพิเศษแนะนำ (Calendar#3) — จาก almanac.recommendedActivities (advance-only; ไม่อยู่ใน FREE fields)
    recommendedActivities: arr(a.recommendedActivities).map((x) => {
      const xx = x as { key?: unknown; title?: unknown; dayLabel?: unknown; desc?: unknown }
      return { key: str(xx.key), title: str(xx.title), dayLabel: str(xx.dayLabel), desc: str(xx.desc) }
    }).filter((x) => x.title !== ''),
  }
}

// ── #226 · the paywall, at the SOURCE ────────────────────────────────────────────────────────────────
// Until this shipped, /api/v2/day-detail returned every field to everyone and the SCREEN hid the paid
// ones behind `{paid && …}`. That is not a gate: the whole object was already in the browser before the
// tier was evaluated — Network tab, `curl`, anything. UI hiding is a layout decision, never an access one.
//
// 🔴 ALLOW-LIST, NOT A DENY-LIST — the single most important line in this file.
// A deny-list ("delete compatAreas, insight, …") is correct only for the fields that exist TODAY. bazi is
// an upstream we do not own; the day mapper grows when it grows, and every field added later would ship to
// free users automatically until somebody remembered to extend the list. With an allow-list the default
// for anything new is "not sent", and the failure mode of forgetting is a missing free field (visible,
// harmless) instead of a leaked paid one (invisible, costs money).
//
// The list below is exactly what the FREE screen renders — traced call site by call site in
// pages/v2/calendar/[date].tsx, not guessed:
//   percent → PersonalCalendarUpsell (the free upsell card ITSELF shows the score — cutting it breaks the
//             thing that sells the upgrade) · yams → YamTimes (free sees the list; the ADD button is what
//             remindersLocked disables) · luckyColors + dayDeity → LuckyColors · summary/suitable/avoid/
//             ganzhi/grade/date/wanPhra → the header + score card.
export const FREE_DAY_DETAIL_FIELDS = [
  'date',
  'dayGanzhi',
  'monthGanzhi', // เสาเดือน/ปี — ข้อมูลปฏิทินทั่วไป โชว์บนการ์ดคะแนนทุก tier (รูป 8b)
  'yearGanzhi',
  'overallPercent',
  'grade',
  'universal', // คะแนนสากล — ข้อมูลปฏิทินทั่วไป ไม่ใช่ของเฉพาะบุคคล (Kittipon 2026-10-20)
  'dayClash', // วันชงดิถี — สัญญาณเตือนความปลอดภัย (summary ก็โชว์อยู่แล้ว) ให้ฟรีเห็นชิปด้วย
  'summary',
  'suitable',
  'avoid',
  'yams',
  'dayDeity',
  'wanPhra',
  'solarTerm', // วันเปลี่ยนสารท — ข้อมูลปฏิทินทั่วไป (ฟรี)
  'colors',
  // 🔴 luckyDirection IS free — corrected after a proper sweep. My first pass called it paid-only because
  // its only match in pages/v2/calendar/[date].tsx is `<EightGates …>` under `{paid && advanced && …}`.
  // That was a scope-of-check error: <DayScoreCard/> renders for EVERYONE (it is the score card, not a paid
  // section) and shows a "ทิศมงคล …" chip from this field via its own prop. Grepping the PAGE cannot see a
  // field a COMPONENT reads — the sweep has to follow the tree.
  'luckyDirection',
  'specialDays', // วันมงคล/วันพิเศษ — แท็กวันระดับ header (ฟรี)
  'badDirection', // ทิศร้าย — คู่กับ luckyDirection (ฟรี)
] as const satisfies readonly (keyof DayDetail)[]

/** The free-tier view of a day. Paid fields are ABSENT (not null, not empty) — a caller cannot tell a
 *  trimmed field from one bazi never returned, and there is nothing to un-hide.
 *  `dithi` is the one field carried PARTIALLY: see FREE_DITHI_KEYS below. */
export type FreeDayDetail = Pick<DayDetail, (typeof FREE_DAY_DETAIL_FIELDS)[number]> & {
  dithi: Pick<DayDetail['dithi'], 'officer'>
}

// `dithi` is not free-or-paid, it is BOTH — the only field in the payload that splits inside itself.
//   officer      → the free score card's chip (<DayScoreCard/>, rendered for every tier)
//   officerDesc  → the paid <Dithi/> section
//   jianchu      → the paid <Dithi/> section
// Cutting the whole object would silently remove a chip a free user sees today; keeping the whole object
// would ship the paid section's text. So the trim goes one level deeper here, and ONLY here.
const FREE_DITHI_KEYS = ['officer'] as const satisfies readonly (keyof DayDetail['dithi'])[]

/**
 * Keep only the free fields. PURE — the route calls it on the way OUT, so the server cache can keep
 * storing the FULL day (one upstream computation serves both tiers, and a free user's cached copy can
 * never be handed to a paying one).
 *
 * 🔴 Fields deliberately NOT in the list, and why:
 *   compatAreas · insight · advice · gates · spirits — the paid sections (ใบ #226's DoD)
 *   dithi.officerDesc · dithi.jianchu — the paid half of the split field above
 *   verdict · dayPillars · ownerPillars — no consumer at all today (day-detail-adapter maps none of the
 *     three), so they are over-fetch rather than a leak; they stay out because the allow-list only carries
 *     what the free screen actually renders. Wiring MyChart is μุน's ticket, not this one.
 */
export function pickFreeDayDetail(detail: DayDetail): FreeDayDetail {
  const out = {} as Record<string, unknown>
  for (const k of FREE_DAY_DETAIL_FIELDS) out[k] = detail[k]
  const dithi = {} as Record<string, unknown>
  for (const k of FREE_DITHI_KEYS) dithi[k] = detail.dithi?.[k]
  out.dithi = dithi
  return out as FreeDayDetail
}
