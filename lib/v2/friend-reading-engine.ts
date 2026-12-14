// lib/v2/friend-reading-engine.ts — เรียก engine สองทางสำหรับ "ดูดวงเพื่อน" (ประชุม 24 พ.ย. ข้อ 2) server-only
//   public-calc     → ชะตา (ChartPayload แบบเดียวกับหน้าดวง) + เสา 4 ต้น
//   reading-essence → ใจความดวง (บุคลิก/นิสัย/ความรัก/ข้อควรระวัง/เทพประจำตัว/จังหวะปี-เดือน)
// แยกจากไฟล์ route เพราะ pages/api ต้องมีแค่ default export · ไม่มีข้อความปั้น เป็นตัวส่งต่อให้ engine ล้วน ๆ
import { baziFetch } from '@/lib/bazi/fetch'
import type { FeCalcInput } from '@/lib/bazi-bridge/input'
import { EngineChartError, buildChartPayload, deriveChartCore, engineInputFor, fetchPublicCalc, type ChartPayload, type PublicCalcResponse } from '@/lib/chart/engine-chart'

const CALL_TIMEOUT_MS = 15000 // เท่า lane ของ /api/destiny — engine ค้างไม่ควรแขวนคำขอ

/** เสาหนึ่งต้นจาก public-calc (ก้าน+กิ่งเป็นอักษรจีน + ธาตุภาษาไทยจาก engine) — ไม่แปลงหรือเดาเอง */
export type FriendPillar = { stem: string; branch: string; stemElement: string; branchElement: string }
export type FriendChart = {
  chart: ChartPayload
  pillars: { year: FriendPillar | null; month: FriendPillar | null; day: FriendPillar | null; hour: FriendPillar | null }
}

type PublicCalcWide = Omit<PublicCalcResponse, 'pillars'> & { pillars?: Record<string, Partial<FriendPillar> | null> | null }

const pillarOf = (p: { stem?: string | null; branch?: string | null; stemElement?: string | null; branchElement?: string | null } | null | undefined): FriendPillar | null =>
  typeof p?.stem === 'string' && typeof p.branch === 'string' && p.stem && p.branch
    ? { stem: p.stem, branch: p.branch, stemElement: String(p.stemElement ?? ''), branchElement: String(p.branchElement ?? '') }
    : null

/** ชะตาของเพื่อน: เรียก public-calc ครั้งเดียว ได้ทั้งชะตาและเสา 4 ต้น (โยน EngineChartError เมื่อ engine ไม่ตอบ/ตอบไม่ได้) */
export async function computeFriendChart(fe: FeCalcInput & { dob: string }, base: string): Promise<FriendChart> {
  const resp = (await fetchPublicCalc(engineInputFor(fe), base)) as PublicCalcWide
  const core = deriveChartCore(resp)
  if (!core) throw new EngineChartError('public-calc answered without a mappable year branch / day stem')
  const p = resp.pillars ?? {}
  return {
    chart: buildChartPayload({ dob: fe.dob, time: typeof fe.time === 'string' ? fe.time : '', gender: String(fe.gender ?? '') }, core, null),
    pillars: { year: pillarOf(p.year), month: pillarOf(p.month), day: pillarOf(p.day), hour: pillarOf(p.hour) },
  }
}

/** ใจความดวงจาก /api/reading/reading-essence — โยนเมื่อ engine ตอบไม่สำเร็จ/ช้าเกิน 15 วินาที (ผู้เรียกจึงไม่หักชี) */
export async function postFriendEssence(rawInput: unknown, base: string): Promise<unknown> {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), CALL_TIMEOUT_MS)
  try {
    const r = await baziFetch(`${base}/api/reading/reading-essence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rawInput),
      signal: ac.signal,
    })
    if (!r.ok) throw new Error(`reading-essence failed (${r.status})`)
    return await r.json()
  } finally {
    clearTimeout(timer)
  }
}

/** slice 36: the four skill scores of ดวงฉัน's blue card — numbers only. domain-power's `basis` (pillar codes) and its
 *  `interpretation` are not passed on: an in-app friend never sees the chart. */
export type FriendSkills = { wealth: number | null; career: number | null; friends: number | null; learning: number | null }
/** slice 36: what the friend page adds to the essence, from the same engine calls ดวงฉัน makes. Each part is
 *  best-effort: a call that fails or is slow leaves its part null and the page leaves that part out. It never blocks
 *  the reading, so it never decides whether a member is charged. */
export type FriendExtras = { skills: FriendSkills | null; tagline: string | null; work: string | null; careerElement: string | null }

const SKILL_KEYS = ['wealth', 'career', 'friends', 'learning'] as const
const scoreOf = (v: unknown): number | null => {
  const s = (v as { score?: unknown } | null | undefined)?.score
  return typeof s === 'number' && Number.isFinite(s) ? Math.max(0, Math.min(100, s)) : null
}
const textOf = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

async function postJson(path: string, body: unknown, base: string): Promise<unknown> {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), CALL_TIMEOUT_MS)
  try {
    const r = await baziFetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal,
    })
    if (!r.ok) throw new Error(`${path} failed (${r.status})`)
    return await r.json()
  } finally {
    clearTimeout(timer)
  }
}

/** domain-power, element-summary and career-finance for the friend's birth (rawInput as toBaziInput builds it) */
export async function postFriendExtras(rawInput: unknown, base: string): Promise<FriendExtras> {
  const [dp, es, cf] = await Promise.allSettled([
    postJson('/api/bazi/domain-power', rawInput, base),
    postJson('/api/bazi/element-summary', { person: rawInput }, base),
    postJson('/api/reading/career-finance', rawInput, base),
  ])
  const powers = dp.status === 'fulfilled' ? (dp.value as { domainPower?: Record<string, unknown> } | null)?.domainPower : null
  const skills = powers && typeof powers === 'object'
    ? (Object.fromEntries(SKILL_KEYS.map((k) => [k, scoreOf(powers[k])])) as FriendSkills)
    : null
  const career = cf.status === 'fulfilled' ? (cf.value as { career?: { essence?: unknown; doElement?: unknown } | null } | null)?.career : null
  return {
    skills: skills && SKILL_KEYS.some((k) => skills[k] !== null) ? skills : null,
    tagline: es.status === 'fulfilled' ? textOf((es.value as { tagline?: unknown } | null)?.tagline) : null,
    work: textOf(career?.essence),
    careerElement: textOf(career?.doElement),
  }
}
