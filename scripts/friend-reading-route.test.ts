// scripts/friend-reading-route.test.ts — BFF ดูดวงเพื่อน /api/v2/friends/reading + กติกา (ประชุม 24 พ.ย. ข้อ 2 · slice 20)
//
// 🔴 MUTANT CONTRACT (each reddens `npm test`):
//   FR1 เปิดหน้า (GET) ต้องไม่คำนวณและไม่หักชี — ถามราคาอย่างเดียว
//   FR2 คำนวณก่อน หักทีหลัง: engine คำนวณล้ม → 502 และไม่ยิง /api/qi/spend เด็ดขาด
//   FR3 หักไม่ได้ (409) → 402 พร้อมยอดจริง ไม่มีดวงติดมา และปล่อยแถวที่จองไว้ (ครั้งหน้าจ่ายใหม่ได้)
//   FR4 สิทธิ์ตามแพ็กเกจ: Free 0 · Plus 3 · Pro 10 คนฟรี · เกินสิทธิ์ 30 ชีครั้งเดียว · เปิดแล้วดูซ้ำฟรี
//   FR5 ตารางยังไม่พร้อม → 503 ไม่หักชี
//   FR6 อ่านได้เฉพาะเพื่อนในรายชื่อของตัวเอง: where ต้องมีทั้ง id และ user_id · ไม่มี session → 401 ไม่แตะอะไร
//   FR7 วันเกิดใช้คำนวณไม่ได้ → 422 ก่อนเรียก engine
//   FR8 หักครั้งเดียวต่อเพื่อน: จองแถวไม่ได้ (เปิดไปแล้ว) → ไม่ยิง spend
//   FR9 คู่ชวนกันเข้าแอป → ฟรี ไม่เขียนแถว ไม่นับสิทธิ์
//   FR10 เพื่อนในแอป → ไม่มีผังดวง เสา ปีเกิด เวลาเกิดใน response
//   FR11 สวิตช์ปิด (ค่าตั้งต้น) → GET ไม่มีราคา · POST 503 ไม่แตะ DB/engine
//   FR13 (slice 31) a reservation another tap is still paying for is not an opening: 409 plan_changed, no reading,
//        no spend · a reservation left by a dead request is a paid opening again (30 QI, spend sent with once)
//   FR14 (slice 36) the quote (GET) carries no skill score, tagline, work text or reading, and calls no engine
//        reading · POST adds them best-effort: skill scores as numbers only (no pillar basis, no interpretation),
//        work from career-finance inside the prediction · in-app friends get them without bold labels · the extra
//        calls failing still opens and charges as before (they never decide a charge)
//   FR12 (slice 26 · D1, slice 27) เพื่อนในแอป → ป้ายตัวหนาทุกป้าย (รวมป้ายไทยล้วน เช่น **มะโรง×จอ**) ถูกตัดจากทุกช่อง · เพื่อนที่กรอกเองได้ป้ายครบ
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({
  session: null as null | { userId: string },
  friendRow: undefined as Record<string, unknown> | undefined,
  userRow: undefined as Record<string, unknown> | undefined,
  friendTable: null as unknown,
  wheres: [] as unknown[],
  membership: { isPaid: false, tier: null as string | null },
  slots: {
    rows: [] as Array<{ friend_id: string; basis: string; pending?: boolean; stale?: boolean }>, down: false, includedOk: true, claimOk: true, writeThrows: false, pair: false,
    /** what another request left on the friend when this one's claim loses (slice 31) */
    raceRow: null as null | { friend_id: string; basis: string; pending?: boolean },
    taken: [] as string[], claimed: [] as string[], released: [] as string[], settled: [] as Array<[string, number]>,
  },
  calcOk: true,
  essenceOk: true,
  essence: null as unknown,
  /** slice 36: domain-power / element-summary / career-finance answer (false → 500) */
  extrasOk: true,
  tagline: 'สายน้ำที่ปรับตัวได้',
  share: null as null | { element: boolean; birthday: boolean; match: boolean },
  spendStatus: 200,
  walletQi: 120,
  calls: [] as Array<{ url: string; method: string; body: unknown }>,
}))

vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({
      from: (table: unknown) => ({
        where: (w: unknown) => ({
          limit: async () => {
            h.wheres.push({ table, w })
            return table === h.friendTable ? (h.friendRow ? [h.friendRow] : []) : h.userRow ? [h.userRow] : []
          },
        }),
      }),
    }),
  },
}))

vi.mock('@/lib/db/schema', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db/schema')>()
  h.friendTable = actual.memberWithFriend
  return actual
})

vi.mock('@/lib/bazi/fetch', () => ({
  baziFetch: vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
    const u = String(url)
    const method = init?.method ?? 'GET'
    h.calls.push({ url: u, method, body: init?.body ? JSON.parse(init.body) : null })
    const json = (b: unknown, status = 200) => ({ ok: status < 400, status, json: async () => b })
    if (u.includes('/api/qi/wallet')) return json({ qi: h.walletQi })
    if (u.includes('/api/reading/reading-essence')) return h.essenceOk ? json(h.essence ?? ESSENCE) : json({ error: 'boom' }, 500)
    if (u.includes('/api/bazi/domain-power')) return h.extrasOk ? json(DOMAIN_POWER) : json({ error: 'boom' }, 500)
    if (u.includes('/api/bazi/element-summary')) return h.extrasOk ? json({ dayMaster: '癸', dayGanzhi: '癸丑', elementTh: 'น้ำ', tagline: h.tagline }) : json({ error: 'boom' }, 500)
    if (u.includes('/api/reading/career-finance')) return h.extrasOk ? json(CAREER) : json({ error: 'boom' }, 500)
    if (u.includes('/api/qi/spend')) return h.spendStatus === 200 ? json({ code: 'friend_reading', spentQi: 30, qi: 7 }) : json({ error: h.spendStatus === 409 ? 'แต้ม Qi ไม่พอ' : 'boom' }, h.spendStatus)
    return json({}, 404)
  }),
}))

vi.mock('@/lib/chart/engine-chart', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/chart/engine-chart')>()
  return { ...actual, fetchPublicCalc: vi.fn(async () => { if (!h.calcOk) throw new actual.EngineChartError('public-calc unreachable'); return CALC }) }
})

vi.mock('@/lib/v2/friend-privacy', () => ({ mayReadMember: async () => true })) // slice 19: hide/block is tested in friends-page-figma
vi.mock('@/lib/v2/friend-share', () => { // slice 33: what a friend shares is tested in friend-requests
  const all = { element: true, birthday: true, match: true }
  return { SHARE_ALL: all, shareOf: async () => h.share ?? all }
})
vi.mock('@/lib/v2/resolve-user', () => ({
  resolveRouteMember: vi.fn(async (req: { cookies?: Record<string, string> }) =>
    h.session
      ? { ok: true, userId: h.session.userId }
      : { ok: false, status: 401, body: { code: 'not_authenticated', error: 'not signed in' } }),
}))

vi.mock('@/lib/v2/subscription', () => ({
  resolveSubscription: vi.fn(async () => h.membership),
}))

vi.mock('@/lib/bazi-bridge/engine-birth', () => ({
  mergeEngineBirth: vi.fn(async (_id: string, row: unknown) => row),
}))

vi.mock('@/lib/v2/friend-reading-slots', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/v2/friend-reading-slots')>()
  return {
    ...actual,
    friendUnlockState: vi.fn(async (_userId: string, friendId: string) => {
      if (h.slots.down) throw new actual.FriendSlotStoreUnavailable()
      const mine = h.slots.rows.find((r) => r.friend_id === friendId)
      return {
        unlocked: !!mine && !mine.pending && !mine.stale,
        pending: !!mine?.pending,
        stale: !!mine?.stale,
        includedUsed: h.slots.rows.filter((r) => r.basis === 'included').length,
      }
    }),
    takeIncluded: vi.fn(async (_userId: string, friendId: string) => {
      if (h.slots.writeThrows) throw new actual.FriendSlotStoreUnavailable()
      h.slots.taken.push(friendId)
      if (!h.slots.includedOk) return false
      h.slots.rows.push({ friend_id: friendId, basis: 'included' })
      return true
    }),
    claimPaid: vi.fn(async (_userId: string, friendId: string) => {
      if (h.slots.writeThrows) throw new actual.FriendSlotStoreUnavailable()
      h.slots.claimed.push(friendId)
      if (!h.slots.claimOk) {
        if (h.slots.raceRow) h.slots.rows.push(h.slots.raceRow)
        return false
      }
      h.slots.rows = h.slots.rows.filter((r) => !(r.friend_id === friendId && r.stale)) // a dead reservation is taken over
      h.slots.rows.push({ friend_id: friendId, basis: 'qi', pending: true })
      return true
    }),
    settlePaid: vi.fn(async (_userId: string, friendId: string, qi: number) => {
      h.slots.settled.push([friendId, qi])
      for (const r of h.slots.rows) if (r.friend_id === friendId) r.pending = false
    }),
    releasePaid: vi.fn(async (_userId: string, friendId: string) => {
      h.slots.released.push(friendId)
      h.slots.rows = h.slots.rows.filter((r) => r.friend_id !== friendId)
    }),
    isInvitePair: vi.fn(async () => h.slots.pair),
  }
})

import handler from '@/pages/api/v2/friends/reading'
import { allowanceTier, friendReadingEnabled, friendReadingPlan, FRIEND_ALLOWANCE, FRIEND_READING_CODE, FRIEND_READING_QI } from '@/features/v2-friends/reading-policy'

const ME = '11111111-1111-4111-8111-111111111111'
const CALC = {
  dayMaster: '癸',
  pillars: {
    year: { stem: '丁', branch: '未', stemElement: 'ไฟ', branchElement: 'ดิน' },
    month: { stem: '壬', branch: '子', stemElement: 'น้ำ', branchElement: 'น้ำ' },
    day: { stem: '癸', branch: '丑', stemElement: 'น้ำ', branchElement: 'ดิน' },
    hour: { stem: '戊', branch: '午', stemElement: 'ดิน', branchElement: 'ไฟ' },
  },
}
const DOMAIN_POWER = { domainPower: {
  wealth: { score: 47.78, band: 'balanced', basis: ['癸丑|壬子'] },
  career: { score: 50, band: 'balanced', basis: ['癸丑'] },
  friends: { score: 120, band: 'strong', basis: ['癸丑'], interpretation: 'สนิทใจกับเพื่อนเก่า' },
  learning: { score: 'x', band: 'weak' },
} }
const CAREER = { career: { doElement: 'ดิน', avoidElement: 'ทอง', essence: '**อาชีพ/ธุรกิจ ธาตุดิน** ซื้อขายที่ดิน', context: 'ดิถีธาตุน้ำ · เดือนธาตุน้ำ → ธาตุดิน' } }
const ESSENCE = { prediction: { personality: 'P', habit: 'H', love: 'L' }, cautions: ['c1'], deity: 'D', luck: { year: { label: 'Y', text: 'yt' }, month: null } }
const friend = (over: Record<string, unknown> = {}) => ({
  id: 'f1', userId: ME, name: 'สมศรี', surname: '', pictureUrl: null, memberId: '', member: '',
  dob: '1995-06-15', time: '09:30', isRememberTime: true, gender: 'FEMALE', placeName: '',
  ...over,
})

async function call(method: 'GET' | 'POST', opts: { id?: string; body?: unknown } = {}) {
  const out = { status: 200, body: undefined as unknown }
  const res: Record<string, unknown> = {
    statusCode: 200,
    status(c: number) { out.status = c; return res },
    json(b: unknown) { out.body = b; return res },
    setHeader() { return res },
  }
  const req = { method, query: opts.id !== undefined ? { id: opts.id } : {}, body: opts.body ?? {}, cookies: {}, headers: {} }
  await handler(req as never, res as never)
  return out
}
const engineCalls = (part: string) => h.calls.filter((c) => c.url.includes(part))

/** คอลัมน์+ค่าที่ปรากฏใน where ของ drizzle (เดิน queryChunks) — ใช้พิสูจน์ว่า route กรองทั้ง id และเจ้าของ */
function whereParts(w: unknown): { columns: string[]; values: unknown[] } {
  const columns: string[] = []
  const values: unknown[] = []
  const seen = new Set<object>() // วัตถุของ drizzle อ้างกันเป็นวง (column.table ↔ columns) กันเดินซ้ำ
  const walk = (n: unknown): void => {
    if (!n || typeof n !== 'object' || seen.has(n)) return
    seen.add(n)
    if (Array.isArray(n)) return n.forEach(walk)
    const ctor = (n as object).constructor?.name
    if (ctor === 'Param') values.push((n as { value: unknown }).value)
    if (ctor === 'StringChunk') return
    if (typeof (n as { name?: unknown }).name === 'string' && (n as { table?: unknown }).table) columns.push((n as { name: string }).name)
    for (const v of Object.values(n)) if (v && typeof v === 'object') walk(v)
  }
  walk(w)
  return { columns, values }
}

beforeEach(() => {
  h.session = { userId: ME }
  h.friendRow = friend()
  h.userRow = undefined
  h.wheres.length = 0
  h.membership = { isPaid: false, tier: null }
  h.slots = { rows: [], down: false, includedOk: true, claimOk: true, writeThrows: false, pair: false, raceRow: null, taken: [], claimed: [], released: [], settled: [] }
  process.env.FRIEND_READING_ENABLED = 'on'
  h.calcOk = true
  h.essenceOk = true
  h.essence = null
  h.extrasOk = true
  h.tagline = 'สายน้ำที่ปรับตัวได้'
  h.share = null
  h.spendStatus = 200
  h.walletQi = 120
  h.calls.length = 0
})

afterEach(() => {
  delete process.env.FRIEND_READING_ENABLED
})

const PRO = { isPaid: true, tier: 'PRO' }
const PLUS = { isPaid: true, tier: 'PLUS' }
type Body = Record<string, unknown> & { plan?: { basis: string; priceQi: number }; charge?: unknown; allowance?: unknown }

describe('กติกา (pure)', () => {
  it('ราคาและสิทธิ์: 30 ชี · Free 0 / Plus 3 / Pro 10 · code friend_reading', () => {
    expect(FRIEND_READING_QI).toBe(30)
    expect(FRIEND_ALLOWANCE).toEqual({ FREE: 0, PLUS: 3, PRO: 10 })
    expect(FRIEND_READING_CODE).toBe('friend_reading')
  })

  it('🔴 FR4 friendReadingPlan: คู่ชวน > เปิดแล้ว > สิทธิ์ฟรี > 30 ชี', () => {
    const plan = (tier: 'FREE' | 'PLUS' | 'PRO', includedUsed: number, unlocked = false, referral = false) => friendReadingPlan({ tier, includedUsed, unlocked, referral })
    expect(plan('FREE', 0)).toEqual({ basis: 'qi', priceQi: 30, includedUsedAfter: 0 })
    expect(plan('PLUS', 2)).toEqual({ basis: 'included', priceQi: 0, includedUsedAfter: 3 })
    expect(plan('PLUS', 3)).toEqual({ basis: 'qi', priceQi: 30, includedUsedAfter: 3 })
    expect(plan('PRO', 9)).toEqual({ basis: 'included', priceQi: 0, includedUsedAfter: 10 })
    expect(plan('PRO', 10)).toMatchObject({ basis: 'qi', priceQi: 30 })
    expect(plan('FREE', 0, true)).toEqual({ basis: 'unlocked', priceQi: 0, includedUsedAfter: 0 })
    expect(plan('PRO', 10, true)).toMatchObject({ basis: 'unlocked', priceQi: 0 })
    expect(plan('FREE', 0, false, true)).toEqual({ basis: 'referral', priceQi: 0, includedUsedAfter: 0 })
  })

  it('allowanceTier: ต้องจ่ายแล้วจริง (isPaid === true) · tier แปลก/อ่านไม่ได้ → FREE', () => {
    expect(allowanceTier(PRO)).toBe('PRO')
    expect(allowanceTier(PLUS)).toBe('PLUS')
    expect(allowanceTier({ isPaid: false, tier: 'PRO' })).toBe('FREE')
    expect(allowanceTier({ isPaid: null, tier: 'PRO' })).toBe('FREE')
    expect(allowanceTier({ isPaid: true, tier: 'GOLD' })).toBe('FREE')
    expect(allowanceTier(null)).toBe('FREE')
  })

  it('🔴 FR11 สวิตช์: ปิดเป็นค่าตั้งต้น · เปิดเฉพาะค่าที่ตั้งใจ', () => {
    expect(friendReadingEnabled(undefined)).toBe(false)
    expect(friendReadingEnabled('')).toBe(false)
    expect(friendReadingEnabled('off')).toBe(false)
    expect(friendReadingEnabled('onn')).toBe(false)
    expect(friendReadingEnabled('on')).toBe(true)
    expect(friendReadingEnabled(' TRUE ')).toBe(true)
    expect(friendReadingEnabled('1')).toBe(true)
  })
})

describe('GET /api/v2/friends/reading — ใบเสนอราคา', () => {
  it('🔴 FR1 ถามราคา: ไม่คำนวณ ไม่หักชี ไม่เขียนแถว', async () => {
    const out = await call('GET', { id: 'f1' })
    expect(out.status).toBe(200)
    const body = out.body as Body & { friend: { name: string }; canCompute: boolean; available: boolean; inApp: boolean }
    expect(body.friend.name).toBe('สมศรี')
    expect(body.available).toBe(true)
    expect(body.inApp).toBe(false)
    expect(body.plan).toMatchObject({ basis: 'qi', priceQi: 30 })
    expect(body.allowance).toEqual({ used: 0, max: 0, tier: 'FREE' })
    expect(body.canCompute).toBe(true)
    expect(engineCalls('/api/qi/spend')).toEqual([])
    expect(engineCalls('/api/reading/reading-essence')).toEqual([])
    expect(h.slots.taken).toEqual([])
    expect(h.slots.claimed).toEqual([])
  })

  it('ยอดชีในใบเสนอราคามาจากกระเป๋าจริงของ engine', async () => {
    const out = await call('GET', { id: 'f1' })
    expect((out.body as { balance: number }).balance).toBe(120)
    expect(engineCalls('/api/qi/wallet').length).toBe(1)
  })

  it('FR6 ไม่มี session → 401 ไม่แตะ DB/engine', async () => {
    h.session = null
    const out = await call('GET', { id: 'f1' })
    expect(out.status).toBe(401)
    expect(h.wheres.length).toBe(0)
    expect(h.calls.length).toBe(0)
  })

  it('FR6 ไม่ใช่เพื่อนในรายชื่อของเรา → 404 และ where กรองทั้ง id และ user_id', async () => {
    h.friendRow = undefined
    const out = await call('GET', { id: 'someone-elses' })
    expect(out.status).toBe(404)
    const parts = whereParts((h.wheres[0] as { w: unknown }).w)
    expect(parts.columns).toEqual(expect.arrayContaining(['id', 'user_id']))
    expect(parts.values).toEqual(expect.arrayContaining(['someone-elses', ME]))
  })

  it('id รูปแบบไม่ถูก → 400 ก่อนเข้า DB', async () => {
    const out = await call('GET', { id: "../etc' OR 1=1 --" })
    expect(out.status).toBe(400)
    expect(h.wheres.length).toBe(0)
  })

  it('FR4 Plus ใช้สิทธิ์ไป 2 คน → included + allowance {2/3 PLUS} · ไม่ถามยอดชี', async () => {
    h.membership = PLUS
    h.slots.rows = [{ friend_id: 'a', basis: 'included' }, { friend_id: 'b', basis: 'included' }, { friend_id: 'c', basis: 'qi' }]
    const out = await call('GET', { id: 'f1' })
    const body = out.body as Body
    expect(body.plan?.basis).toBe('included')
    expect(body.allowance).toEqual({ used: 2, max: 3, tier: 'PLUS' })
    expect(body.balance).toBeNull()
    expect(engineCalls('/api/qi/wallet')).toEqual([])
  })

  it('FR4 เปิดเพื่อนคนนี้แล้ว (แม้ตอนนี้เป็น Free) → unlocked ราคา 0', async () => {
    h.slots.rows = [{ friend_id: 'f1', basis: 'qi' }]
    const out = await call('GET', { id: 'f1' })
    expect((out.body as Body).plan).toMatchObject({ basis: 'unlocked', priceQi: 0 })
  })

  it('🔴 FR5 ตารางยังไม่พร้อม → 503 (ทุกแพ็กเกจ)', async () => {
    h.slots.down = true
    expect((await call('GET', { id: 'f1' })).status).toBe(503)
    h.membership = PRO
    expect((await call('GET', { id: 'f1' })).status).toBe(503)
  })

  it('วันเกิดใช้คำนวณไม่ได้ → canCompute=false (ยังไม่คำนวณให้)', async () => {
    h.friendRow = friend({ dob: 'not-a-date' })
    const out = await call('GET', { id: 'f1' })
    expect((out.body as { canCompute: boolean }).canCompute).toBe(false)
  })

  it('🔴 FR9 คู่ชวนกันเข้าแอป → referral ราคา 0 ไม่อ่านตาราง (ตารางล่มก็ยังได้)', async () => {
    h.friendRow = friend({ memberId: 'friend-account', dob: '', time: '' })
    h.userRow = { name: 'มานพ', dob: '1988-02-29', time: '07:15', gender: 'MALE', placeName: '', isRememberTime: true, pictureUrl: null }
    h.slots.pair = true
    h.slots.down = true
    const out = await call('GET', { id: 'f1' })
    expect(out.status).toBe(200)
    const body = out.body as Body & { inApp: boolean; hasBirthTime: unknown }
    expect(body.plan).toMatchObject({ basis: 'referral', priceQi: 0 })
    expect(body.inApp).toBe(true)
    expect(body.hasBirthTime).toBeNull() // เพื่อนในแอปไม่บอกแม้แต่ว่ามีเวลาเกิด
  })

  it('🔴 FR11 สวิตช์ปิด → 200 available=false ไม่มีราคา ไม่อ่านตาราง ไม่ถามยอด', async () => {
    delete process.env.FRIEND_READING_ENABLED
    h.slots.down = true
    const out = await call('GET', { id: 'f1' })
    expect(out.status).toBe(200)
    expect(out.body).toMatchObject({ available: false, plan: null, allowance: null, balance: null, friend: { name: 'สมศรี' } })
    expect(h.calls).toEqual([])
  })
})

describe('POST /api/v2/friends/reading — คำนวณแล้วค่อยเปิดเพื่อน', () => {
  it('Free: คำนวณสำเร็จ → จองแถว → หัก 30 ชี (friend_reading + ref ของเพื่อน) → บันทึกยอดที่หัก → ส่งดวง', async () => {
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(200)
    const body = out.body as Body & { ok: boolean; balance: number; reading: typeof ESSENCE; pillars: { day: { stem: string } }; friend: { name: string } }
    expect(body.ok).toBe(true)
    expect(body.charge).toEqual({ basis: 'qi', qi: 30 })
    expect(body.balance).toBe(7)
    expect(body.reading).toEqual({ ...ESSENCE, prediction: { ...ESSENCE.prediction, work: CAREER.career.essence } }) // slice 36: work from career-finance
    expect(body.pillars.day.stem).toBe('癸')
    expect(body.friend.name).toBe('สมศรี')
    const spend = engineCalls('/api/qi/spend')
    expect(spend.length).toBe(1)
    // slice 31: once — a spend whose answer is lost is handed back, not taken again, when the member taps again
    expect(spend[0].body).toEqual({ anonId: ME, code: 'friend_reading', ref: 'friend:f1', once: true })
    expect(h.slots.claimed).toEqual(['f1'])
    expect(h.slots.settled).toEqual([['f1', 30]])
    const order = h.calls.map((c) => c.url).join(' ')
    expect(order.indexOf('/api/reading/reading-essence')).toBeLessThan(order.indexOf('/api/qi/spend'))
  })

  it('🔴 FR11 slice 31: the screen showed a free reading but the plan is now 30 QI → 409 plan_changed, nothing reserved or charged', async () => {
    for (const body of [{ id: 'f1', priceQi: 0 }, { id: 'f1' }, { id: 'f1', priceQi: 'x' }]) {
      h.calls.length = 0
      const out = await call('POST', { body })
      expect(out.status, JSON.stringify(body)).toBe(409)
      expect((out.body as { code?: string }).code).toBe('plan_changed')
      expect(engineCalls('/api/qi/spend')).toEqual([])
      expect(h.slots.claimed).toEqual([])
    }
  })

  it('🔴 FR4 ดูซ้ำเพื่อนที่เปิดแล้ว → ฟรี ไม่จอง ไม่หัก', async () => {
    h.slots.rows = [{ friend_id: 'f1', basis: 'qi' }]
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(200)
    expect((out.body as Body).charge).toEqual({ basis: 'unlocked', qi: 0 })
    expect(h.slots.claimed).toEqual([])
    expect(engineCalls('/api/qi/spend')).toEqual([])
  })

  it('🔴 FR8 จองแถวไม่ได้ (อีกคำขอเปิดไปแล้ว) → ไม่ยิง spend ซ้ำ ดวงออกแบบดูซ้ำฟรี', async () => {
    h.slots.claimOk = false
    h.slots.raceRow = { friend_id: 'f1', basis: 'qi' } // the other request paid and settled
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(200)
    expect((out.body as Body).charge).toEqual({ basis: 'unlocked', qi: 0 })
    expect(engineCalls('/api/qi/spend')).toEqual([])
  })

  it('🔴 FR13 slice 31: two taps at once — the claim loses to a payment still running → 409, no reading, no spend', async () => {
    h.slots.claimOk = false
    h.slots.raceRow = { friend_id: 'f1', basis: 'qi', pending: true }
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(409)
    expect((out.body as { code?: string }).code).toBe('plan_changed')
    expect(out.body).not.toHaveProperty('reading')
    expect(engineCalls('/api/qi/spend')).toEqual([])
  })

  it('🔴 FR13 slice 31: a tap while this friend is already being paid for → 409 before any work, even for a Plus member with free readings left', async () => {
    h.membership = { isPaid: true, tier: 'PLUS' }
    h.slots.rows = [{ friend_id: 'f1', basis: 'qi', pending: true }]
    const quote = await call('GET', { id: 'f1' })
    expect((quote.body as { plan: { basis: string; priceQi: number } }).plan).toMatchObject({ basis: 'qi', priceQi: FRIEND_READING_QI })
    for (const priceQi of [0, 30]) {
      const out = await call('POST', { body: { id: 'f1', priceQi } })
      expect(out.status).toBe(409)
      expect((out.body as { code?: string }).code).toBe('plan_changed')
    }
    expect(engineCalls('/api/reading/reading-essence')).toEqual([])
    expect(engineCalls('/api/qi/spend')).toEqual([])
    expect(h.slots.claimed).toEqual([])
    expect(h.slots.taken).toEqual([])
  })

  it('🔴 FR13 slice 31: a reservation left by a dead request is paid for again, with once, and then opens', async () => {
    h.membership = { isPaid: true, tier: 'PLUS' }
    h.slots.rows = [{ friend_id: 'f1', basis: 'qi', stale: true }]
    const quote = await call('GET', { id: 'f1' })
    expect((quote.body as { plan: { basis: string; priceQi: number } }).plan).toMatchObject({ basis: 'qi', priceQi: FRIEND_READING_QI })
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(200)
    expect((out.body as Body).charge).toEqual({ basis: 'qi', qi: 30 })
    expect(h.slots.taken).toEqual([]) // not re-planned onto the free allowance
    expect(engineCalls('/api/qi/spend').map((c) => (c.body as { once?: unknown }).once)).toEqual([true])
    expect(h.slots.settled).toEqual([['f1', 30]])
  })

  it('🔴 FR2 engine คำนวณล้ม (public-calc ล้ม) → 502 ไม่จอง ไม่หัก', async () => {
    h.calcOk = false
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(502)
    expect((out.body as { code?: string }).code).toBe('engine_unavailable')
    expect(engineCalls('/api/qi/spend')).toEqual([])
    expect(h.slots.claimed).toEqual([])
    expect(out.body).not.toHaveProperty('reading')
  })

  it('🔴 FR2 reading-essence ล้ม → 502 ไม่หักชีเช่นกัน', async () => {
    h.essenceOk = false
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(502)
    expect(engineCalls('/api/qi/spend')).toEqual([])
  })

  it('🔴 FR3 ชีไม่พอ (engine 409) → 402 พร้อมยอดจริง ไม่มีดวง และปล่อยแถวที่จองไว้', async () => {
    h.spendStatus = 409
    h.walletQi = 12
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(402)
    expect(out.body).toMatchObject({ code: 'insufficient_qi', priceQi: 30, balance: 12 })
    expect(out.body).not.toHaveProperty('reading')
    expect(out.body).not.toHaveProperty('chart')
    expect(h.slots.released).toEqual(['f1'])
    expect(h.slots.rows).toEqual([])
    expect(h.slots.settled).toEqual([])
  })

  it('spend ล้มด้วยอย่างอื่น (500) → 502 ไม่ส่งดวง และปล่อยแถว', async () => {
    h.spendStatus = 500
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(502)
    expect(out.body).not.toHaveProperty('reading')
    expect(h.slots.released).toEqual(['f1'])
  })

  it('🔴 FR4 Pro คนที่ 4 → เปิดด้วยสิทธิ์ฟรี ไม่หักชี allowance 4/10', async () => {
    h.membership = PRO
    h.slots.rows = ['a', 'b', 'c'].map((friend_id) => ({ friend_id, basis: 'included' }))
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(200)
    expect((out.body as Body).charge).toEqual({ basis: 'included', qi: 0 })
    expect((out.body as Body).allowance).toEqual({ used: 4, max: 10, tier: 'PRO' })
    expect(h.slots.taken).toEqual(['f1'])
    expect(engineCalls('/api/qi/spend')).toEqual([])
  })

  it('🔴 FR4 Plus คนที่ 4 (สิทธิ์ 3 หมด) → 30 ชี · แถวที่จ่าย QI ไม่นับเป็นสิทธิ์', async () => {
    h.membership = PLUS
    h.slots.rows = [...['a', 'b', 'c'].map((friend_id) => ({ friend_id, basis: 'included' })), { friend_id: 'd', basis: 'qi' }]
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect((out.body as Body).charge).toEqual({ basis: 'qi', qi: 30 })
    expect(h.slots.taken).toEqual([])
    expect(engineCalls('/api/qi/spend').length).toBe(1)
  })

  it('🔴 สิทธิ์ฟรีหมดระหว่างทาง → 409 plan_changed ไม่หักชีโดยไม่ได้ยืนยัน และไม่ส่งดวง', async () => {
    h.membership = PRO
    h.slots.includedOk = false
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(409)
    expect(out.body).toMatchObject({ code: 'plan_changed' })
    expect(out.body).not.toHaveProperty('reading')
    expect(engineCalls('/api/qi/spend')).toEqual([])
  })

  it('🔴 FR5 ตารางล้มตอนเขียน → 503 และไม่หักชี', async () => {
    h.slots.writeThrows = true
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(503)
    expect(engineCalls('/api/qi/spend')).toEqual([])
    expect(out.body).not.toHaveProperty('reading')
  })

  it('🔴 FR7 วันเกิดใช้คำนวณไม่ได้ → 422 ก่อนเรียก engine ใด ๆ', async () => {
    h.friendRow = friend({ dob: '15/06/2538' })
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(422)
    expect(engineCalls('/api/reading/reading-essence')).toEqual([])
    expect(engineCalls('/api/qi/spend')).toEqual([])
  })

  it('🔴 FR9 + FR10 เพื่อนในแอปที่ชวนกัน → ฟรีไม่เขียนแถว · response ไม่มีผังดวง เสา ปีเกิด เวลาเกิด', async () => {
    h.friendRow = friend({ memberId: 'friend-account', dob: '', time: '', gender: null })
    h.userRow = { name: 'มานพ', dob: '1988-02-29', time: '07:15', gender: 'MALE', placeName: '', isRememberTime: true, pictureUrl: 'https://x/m.png' }
    h.slots.pair = true
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(200)
    const body = out.body as Body
    expect(body.charge).toEqual({ basis: 'referral', qi: 0 })
    expect(body.inApp).toBe(true)
    expect(body.birth).toEqual({ dayMonth: '29 ก.พ.' })
    expect(body.element).toBe('น้ำ')
    expect(body.reading).toEqual({ ...ESSENCE, prediction: { ...ESSENCE.prediction, work: 'ซื้อขายที่ดิน' } }) // slice 36: work, its label cut
    expect(body).not.toHaveProperty('pillars')
    expect(body).not.toHaveProperty('chart')
    const raw = JSON.stringify(body)
    expect(raw).not.toContain('1988')
    expect(raw).not.toContain('07:15')
    expect(raw).not.toContain('癸丑')
    expect(h.slots.claimed).toEqual([])
    expect(h.slots.taken).toEqual([])
    expect(engineCalls('/api/qi/spend')).toEqual([])
    // ดวงยังคำนวณจากวันเกิดจริงของเพื่อน (ตาราง user) ไม่ใช่ช่องว่างในแถวรายชื่อ
    expect(engineCalls('/api/reading/reading-essence')[0].body).toMatchObject({ birthDate: '1988-02-29', gender: 'male' })
  })

  it('🔴 FR13 (slice 33) เพื่อนในแอปปิดวันเกิด → ไม่ส่งวันเดือน · ปิดธาตุ → 403 ไม่คำนวณ · ปิดความเข้ากัน → pairOpen false', async () => {
    h.friendRow = friend({ memberId: 'friend-account', dob: '', time: '', gender: null })
    h.userRow = { name: 'มานพ', dob: '1988-02-29', time: '07:15', gender: 'MALE', placeName: '', isRememberTime: true, pictureUrl: null }
    h.slots.pair = true
    h.share = { element: true, birthday: false, match: false }
    const open = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(open.status).toBe(200)
    expect((open.body as Body).birth).toEqual({ dayMonth: '' })
    expect(JSON.stringify(open.body)).not.toContain('29 ก.พ.')
    expect(((await call('GET', { id: 'f1' })).body as Body).pairOpen).toBe(false)
    h.calls = []
    h.share = { element: false, birthday: true, match: false }
    expect((await call('POST', { body: { id: 'f1', priceQi: 30 } })).status).toBe(403)
    expect(h.calls).toEqual([])
  })

  it('FR10 เพื่อนในแอปที่ไม่ใช่คู่ชวน → คิดราคาตามกติกาปกติ แต่ยังไม่เห็นผังดวง', async () => {
    h.friendRow = friend({ memberId: 'friend-account', dob: '', time: '' })
    h.userRow = { name: 'มานพ', dob: '1988-02-29', time: '', gender: 'MALE', placeName: '', isRememberTime: false, pictureUrl: null }
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect((out.body as Body).charge).toEqual({ basis: 'qi', qi: 30 })
    expect(out.body).not.toHaveProperty('pillars')
  })

  it('🔴 FR11 สวิตช์ปิด → 503 feature_off ไม่แตะ DB หรือ engine', async () => {
    delete process.env.FRIEND_READING_ENABLED
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(503)
    expect(out.body).toMatchObject({ code: 'feature_off' })
    expect(h.wheres).toEqual([])
    expect(h.calls).toEqual([])
  })

  it('FR6 ไม่พบเพื่อน → 404 ไม่คำนวณ', async () => {
    h.friendRow = undefined
    const out = await call('POST', { body: { id: 'nope' } })
    expect(out.status).toBe(404)
    expect(engineCalls('/api/reading/reading-essence')).toEqual([])
  })

  it('POST ไม่มี id → 400 ก่อนเข้า DB', async () => {
    const out = await call('POST', { body: {} })
    expect(out.status).toBe(400)
    expect(h.wheres.length).toBe(0)
  })
})

describe('slice 26 · D1 ป้ายผังดวงในคำทำนาย', () => {
  const LABELLED = {
    prediction: { personality: '**ดิถี 庚 (ทอง) · แข็ง** มั่นใจในตัวเอง', habit: '**ราศีบน 甲午** ขยัน\n\n**ราศีล่าง 午** ใจร้อน', love: '**มะโรง×จอ** รักจริง' },
    cautions: ['**ดิถี 庚 · แข็ง** ระวังใจร้อน'], deity: 'เทพ', luck: { year: { label: 'Y', text: '**ปีจร 丙午** ปีนี้ดี' }, month: null },
  }
  it('🔴 FR12 เพื่อนในแอป → ไม่มีป้ายผังดวงเหลือในคำทำนาย แต่เนื้อยังอยู่ครบ', async () => {
    h.friendRow = friend({ memberId: 'friend-account', dob: '', time: '', gender: null })
    h.userRow = { name: 'มานพ', dob: '1988-02-29', time: '07:15', gender: 'MALE', placeName: '', isRememberTime: true, pictureUrl: null }
    h.slots.pair = true
    h.essence = LABELLED
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(200)
    const raw = JSON.stringify((out.body as Body).reading)
    expect(raw).not.toContain('ดิถี')
    expect(raw).not.toContain('**')
    for (const ch of ['庚', '甲', '午', '丙']) expect(raw).not.toContain(ch)
    expect((out.body as { reading: typeof LABELLED }).reading.prediction.personality).toBe('มั่นใจในตัวเอง')
    expect((out.body as { reading: typeof LABELLED }).reading.cautions).toEqual(['ระวังใจร้อน'])
    expect(raw).not.toContain('มะโรง×จอ')
    expect((out.body as { reading: typeof LABELLED }).reading.prediction.love).toBe('รักจริง')
    expect((out.body as { reading: typeof LABELLED }).reading.luck.year.text).toBe('ปีนี้ดี')
  })
  it('🔴 FR12 เพื่อนที่กรอกเอง → ได้คำทำนายตามที่ engine ส่งมา ป้ายครบ', async () => {
    h.membership = PRO
    h.essence = LABELLED
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(200)
    expect((out.body as Body).reading).toEqual({ ...LABELLED, prediction: { ...LABELLED.prediction, work: CAREER.career.essence } }) // slice 36: labels kept
  })
})

describe('slice 36 · the friend page as in Figma', () => {
  it('🔴 FR14 the quote carries no skill score, tagline, work or reading, and asks the engine for none', async () => {
    h.membership = PRO
    const out = await call('GET', { id: 'f1' })
    expect(out.status).toBe(200)
    for (const k of ['skills', 'tagline', 'careerElement', 'reading', 'chart', 'pillars']) expect(out.body).not.toHaveProperty(k)
    expect(h.calls.filter((c) => !c.url.includes('/api/qi/wallet'))).toEqual([])
  })

  it('🔴 FR14 POST: skill scores as numbers only, tagline, work from career-finance inside the prediction', async () => {
    h.membership = PRO
    const out = await call('POST', { body: { id: 'f1', priceQi: 0 } })
    expect(out.status).toBe(200)
    const body = out.body as Body & { skills: unknown; tagline: unknown; careerElement: unknown; reading: { prediction: Record<string, unknown> } }
    expect(body.skills).toEqual({ wealth: 47.78, career: 50, friends: 100, learning: null })
    expect(body.tagline).toBe('สายน้ำที่ปรับตัวได้')
    expect(body.careerElement).toBe('ดิน')
    expect(body.reading.prediction).toEqual({ ...ESSENCE.prediction, work: CAREER.career.essence })
    const raw = JSON.stringify(body)
    expect(raw).not.toContain('癸丑|壬子') // domain-power's pillar basis
    expect(raw).not.toContain('สนิทใจกับเพื่อนเก่า') // its interpretation
    expect(raw).not.toContain('เดือนธาตุน้ำ') // career-finance's context names the chart
    expect(engineCalls('/api/bazi/element-summary')[0].body).toMatchObject({ person: { birthDate: '1995-06-15' } })
  })

  it('🔴 FR14 in-app friend: the work text and tagline lose their bold labels like the rest of the reading', async () => {
    h.friendRow = friend({ memberId: 'friend-account', dob: '', time: '', gender: null })
    h.userRow = { name: 'มานพ', dob: '1988-02-29', time: '07:15', gender: 'MALE', placeName: '', isRememberTime: true, pictureUrl: null }
    h.slots.pair = true
    h.tagline = '**ดิถี 癸 (น้ำ)** สายน้ำที่ปรับตัวได้'
    const out = await call('POST', { body: { id: 'f1', priceQi: 0 } })
    const body = out.body as { reading: { prediction: { work?: string } }; tagline: unknown }
    expect(body.reading.prediction.work).toBe('ซื้อขายที่ดิน')
    expect(body.tagline).toBe('สายน้ำที่ปรับตัวได้')
    const raw = JSON.stringify(body)
    expect(raw).not.toContain('**')
    expect(raw).not.toContain('癸丑')
  })

  it('🔴 FR14 the extra calls failing still opens and charges once; the page just has no skills', async () => {
    h.extrasOk = false
    const out = await call('POST', { body: { id: 'f1', priceQi: 30 } })
    expect(out.status).toBe(200)
    const body = out.body as Body & { skills: unknown; reading: unknown }
    expect(body.charge).toEqual({ basis: 'qi', qi: 30 })
    expect(body.skills).toBeNull()
    expect(body.reading).toEqual(ESSENCE)
    expect(engineCalls('/api/qi/spend').length).toBe(1)
  })
})
