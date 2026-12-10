// A friend in the app never shows their birth to the other member (CIEL mumate-home-v3-001 slice 11).
// Found on staging 2026-12-02: the love result showed the friend's "15 มี.ค. 2533 · 09:30 น." under their photo
// and in อ่านเพิ่ม. Owner: "ซ่อนทั้งหมด" — birth date, time, the four pillars and the chart.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { hidePersonBirth, hideMemberPartner, hideMemberPartnerJson, KEPT_PERSON_KEYS } from '@/lib/matching/hide-member-birth'
import { buildWorkResult, type WorkComparison } from '@/features/v2-service/work-comparison'
import { personBirthLine } from '@/features/v2-service/components/CompatResultHero'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

const friendBlock = {
  displayName: 'Mutech 189',
  dayGanzhi: '己丑',
  elementTh: 'ดิน',
  stageTh: 'ดิถีแข็ง',
  nisai: ['ใจเย็น'],
  timeKnown: true,
  birthDate: '1990-03-15',
  birthTime: '09:30',
  fourPillars: { year: { stem: '庚', branch: '午', element: 'ทอง' } },
  chart: { birthDate: '1990-03-15', birthTime: '09:30', pillars: [] },
  somethingNew: 'from a later engine',
}
const me = { displayName: 'ฉัน', birthDate: '1992-08-22', chart: { birthDate: '1992-08-22' } }
const stored = {
  me,
  you: friendBlock,
  result: { result: { engine: 'bazi', percent: 43.33 }, score: 43.33 },
  pairMatch: {
    overall: { percent: 43.33, grade: 'C-' },
    dimensions: [{ key: 'love', percent: 40 }],
    elementInteraction: { summaryTh: 'ดินกับทอง' },
    persons: { a: me, b: friendBlock },
    fourPillars: { a: {}, b: { year: '庚午' } },
  },
}

describe('the friend side is cut to an allowlist', () => {
  it('keeps the name, the day mascot, the element and the personality; drops birth, time, pillars and chart', () => {
    expect([...KEPT_PERSON_KEYS]).toEqual(['displayName', 'dayGanzhi', 'elementTh', 'stageTh', 'nisai'])
    expect(hidePersonBirth(friendBlock)).toEqual({
      inApp: true, displayName: 'Mutech 189', dayGanzhi: '己丑', elementTh: 'ดิน', stageTh: 'ดิถีแข็ง', nisai: ['ใจเย็น'],
    })
    expect(hidePersonBirth(null)).toBeNull()
  })

  it('cuts both copies (you, pairMatch.persons.b), keeps the reader\'s own side and the reading, drops unknown pair-match keys', () => {
    const out = hideMemberPartner(stored) as typeof stored
    const text = JSON.stringify({ you: out.you, b: out.pairMatch.persons.b, top: { ...out.pairMatch, persons: undefined } })
    expect(text).not.toContain('1990')
    expect(text).not.toContain('09:30')
    expect(text).not.toContain('庚')
    expect(out.me).toBe(me)
    expect(out.pairMatch.persons.a).toBe(me)
    expect(out.pairMatch.overall).toEqual({ percent: 43.33, grade: 'C-' })
    expect(out.pairMatch.dimensions).toEqual(stored.pairMatch.dimensions)
    expect('fourPillars' in out.pairMatch).toBe(false)
  })

  it('the route\'s JSON string: same cut, and an unreadable row becomes "{}", never the raw row', () => {
    const out = JSON.parse(hideMemberPartnerJson(JSON.stringify(stored)))
    expect(JSON.stringify(out.you)).not.toContain('1990')
    expect(hideMemberPartnerJson('{not json')).toBe('{}')
    expect(hideMemberPartnerJson(null)).toBe('{}')
  })
})

describe('every route that answers with a reading applies it', () => {
  it('love result: reads is_member and hides the friend side for a member row', () => {
    const route = src('pages/api/v2/matching/[id].ts')
    expect(route).toContain('f.is_member        AS friend_is_member')
    // slice 29: anything but "this row says typed" is hidden, so a deleted friend row hides too
    expect(route).toContain('const hideBirth = row.friend_is_member !== false')
    expect(route).toContain('result: hideBirth ? hideMemberPartnerJson(row.result, inApp) : row.result,')
  })

  it('love calculate: the flow marks a member friend and the route hides their side', () => {
    expect(src('lib/matching/calculate-flow.ts')).toContain('memberFriend: friend.isMember === true }')
    expect(src('pages/api/v2/matching/calculate.ts')).toContain('result: out.memberFriend ? hideMemberPartner(out.result) : out.result')
  })

  it('colleague: a member friend is read from their own profile, and both routes mark them in-app', () => {
    const flow = src('lib/matching/work-compare-flow.ts')
    expect(flow).toContain('await memberFriendBirth(f.memberId, params.userId)') // slice 19: the viewer is checked for hide/block
    expect(flow).toContain('inApp: f?.isMember === true')
    expect(src('pages/api/v2/matching/work/[id].ts')).toContain('inApp: p.isMember === true,')
  })

  it('colleague: an in-app person\'s chart is never sent, everyone else\'s is', () => {
    const comparison = {
      candidates: [
        { index: 0, rankScore: 80, grade: 'A', roles: [] },
        { index: 1, rankScore: 60, grade: 'B', roles: [] },
      ],
      ranking: [0, 1],
      charts: { self: { s: 1 }, candidates: [{ birthDate: '1990-03-15' }, { birthDate: '1985-01-01' }] },
    } as unknown as WorkComparison
    const built = buildWorkResult(comparison, [
      { slot: 0, friendId: 'f0', timeKnown: true, inApp: true },
      { slot: 1, friendId: 'f1', timeKnown: true },
    ])
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.entries.find((e) => e.slot === 0)!.chart).toBeUndefined()
    expect(built.entries.find((e) => e.slot === 1)!.chart).toEqual({ birthDate: '1985-01-01' })
  })
})

describe('the screens name an in-app friend instead of a birth line', () => {
  it('love: hero and อ่านเพิ่ม read personBirthLine, which says เพื่อนในแอป', () => {
    expect(personBirthLine({ inApp: true, birthDate: '1990-03-15', time: '09:30' })).toBe('เพื่อนในแอป')
    expect(personBirthLine({ birthDate: '1990-03-15', time: '09:30' })).not.toBe('เพื่อนในแอป')
  })

  it('colleague: the row\'s birth line', () => {
    expect(src('features/v2-service/components/WorkResultScreen.tsx')).toContain('const birth = entry.person.inApp ? IN_APP_LABEL : birthLineOf(chart, entry.person.timeKnown !== false)')
  })
})
