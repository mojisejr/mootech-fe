// scripts/home-v3-ga.test.tsx — home v3 slice 28: GA ก่อนปล่อย (ประชุม 24 พ.ย. ข้อ 4 · เจ้าของ 2026-12-10)
//
// 🔴 MUTANT CONTRACT:
//   GA1 ชื่อหน้าสำรอง: 6 หน้าที่เคยไม่มี <title> ได้ชื่อ · หน้าที่ไม่รู้จักได้ "MuMate" ไม่ใช่ว่าง ("(not set)" ใน GA)
//   GA2 _app ใส่ชื่อสำรองใน <Head> ก่อน <Component/> (หน้าที่ตั้งชื่อเองชนะ เพราะ next/head เก็บอันหลังสุด)
//   GA3 แต่ละ push ล้างค่าของ event ก่อนหน้า — GTM จำทุกคีย์ และ tag เดียวส่งทุกคีย์ → ไม่มีค่าค้างข้าม event
//   GA4 event ใหม่ (home_click / promo_offer_buy / friend_reading_open) อยู่ในรายการ ไม่มีคีย์ต้องห้าม
//   GA5 home_click นับเฉพาะการกดลิงก์/ปุ่ม และส่งชื่อส่วนที่ใกล้ที่สุด · ทุกส่วนของหน้าแรกมีชื่อ
//   GA6 ลิงก์พุชมี utm บอกชื่อพุช และ #fragment ยังอยู่ท้ายสุด
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fallbackTitle } from '@/lib/page-title'
import { CLEARED_PARAMS, track, validateEvent } from '@/lib/analytics/track'
import { ANALYTICS_EVENTS, FORBIDDEN_PARAM_KEY } from '@/lib/analytics/events'
import { ANALYTICS_CONSENT_COOKIE } from '@/lib/analytics/consent'
import { homeClickArea } from '@/features/v2-home/components/V2HomeScreen'
import { withPushUtm, buildDailyFortunePayload, buildManifestPayload, buildReminderPayload } from '@/lib/push/payload'

const code = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
type DL = Window & { dataLayer?: Array<Record<string, unknown>> }

describe('GA1 fallbackTitle', () => {
  it('หน้าที่เคยไม่มีชื่อได้ชื่อ', () => {
    for (const p of ['/v2', '/v2/login', '/v2/register', '/v2/onboarding', '/v2/first-run', '/v2/chat']) {
      expect(fallbackTitle(p)).toMatch(/^\S.* · MuMate$/)
    }
    expect(fallbackTitle('/v2')).toBe('หน้าแรก · MuMate')
  })
  it('หน้าที่ไม่รู้จัก → MuMate ไม่ใช่ค่าว่าง', () => {
    expect(fallbackTitle('/v2/something/[id]')).toBe('MuMate')
    expect(fallbackTitle('')).toBe('MuMate')
  })
})

describe('GA2 _app', () => {
  it('ชื่อสำรองอยู่ใน <Head> และมาก่อน <Component/>', () => {
    const s = code('pages/_app.tsx')
    const title = s.indexOf('<title>{fallbackTitle(pathname)}</title>')
    expect(title).toBeGreaterThan(-1)
    expect(s.lastIndexOf('<Head>', title)).toBeGreaterThan(-1)
    expect(s.indexOf('<Component {...pageProps} />')).toBeGreaterThan(title)
  })
})

describe('GA3 ไม่มีค่าค้างข้าม event', () => {
  beforeEach(() => {
    ;(window as DL).dataLayer = []
    document.cookie = `${ANALYTICS_CONSENT_COOKIE}=1; Path=/`
  })
  afterEach(() => { document.cookie = `${ANALYTICS_CONSENT_COOKIE}=; Path=/; Max-Age=0` })
  it('ทุกคีย์ที่ประกาศไว้ถูกล้างในทุก push', () => {
    const keys = Object.values(ANALYTICS_EVENTS).flat()
    for (const k of keys) expect(Object.prototype.hasOwnProperty.call(CLEARED_PARAMS, k), k).toBe(true)
    track('promo_offer_view', { offer: 'V2_PRO_MONTHLY' })
    track('home_click', { area: 'fortune_card' })
    const [view, click] = (window as DL).dataLayer!
    expect(view.offer).toBe('V2_PRO_MONTHLY')
    expect(click.event).toBe('home_click')
    expect(click.area).toBe('fortune_card')
    expect('offer' in click).toBe(true)
    expect(click.offer).toBeUndefined()
  })
})

describe('GA4 event ใหม่', () => {
  it('อยู่ในรายการและผ่านการตรวจ', () => {
    expect(validateEvent('home_click', { area: 'shortcuts' })).toBeNull()
    expect(validateEvent('promo_offer_buy', { offer: 'V2_PRO_MONTHLY' })).toBeNull()
    expect(validateEvent('friend_reading_open', { basis: 'qi', friend: 'in_app' })).toBeNull()
    for (const k of ['area', 'offer', 'basis', 'friend']) expect(FORBIDDEN_PARAM_KEY.test(k)).toBe(false)
  })
  it('จุดที่เรียกใช้มีจริง', () => {
    expect(code('features/v2-home/components/PromoPopup.tsx')).toContain("track('promo_offer_buy', { offer: offer.packageCode })")
    expect(code('features/v2-friends/components/FriendFortuneScreen.tsx')).toContain('track("friend_reading_open", { basis, friend: j.inApp ? "in_app" : "typed" })')
  })
})

describe('GA5 home_click', () => {
  it('นับเฉพาะลิงก์/ปุ่ม และส่งชื่อส่วนที่ใกล้ที่สุด', () => {
    document.body.innerHTML = '<div data-track-area="fortune_card"><a href="/v2/calendar"><span id="in-link">x</span></a><p id="plain">y</p></div><button id="loose">z</button>'
    expect(homeClickArea(document.getElementById('in-link'))).toBe('fortune_card')
    expect(homeClickArea(document.getElementById('plain'))).toBeNull()
    expect(homeClickArea(document.getElementById('loose'))).toBeNull()
    expect(homeClickArea(null)).toBeNull()
  })
  it('ทุกส่วนของหน้าแรกมีชื่อ และตัวครอบไม่กระทบ layout', () => {
    const s = code('features/v2-home/components/V2HomeScreen.tsx')
    for (const a of ['header', 'fomo_strip', 'fortune_card', 'shortcuts', 'guide', 'carousel', 'somphong', 'calendar_menu']) {
      expect(s).toContain(`<div data-track-area="${a}" className="contents">`)
    }
    expect(s).toContain('onClick={trackHomeClick}')
  })
})

describe('GA6 ลิงก์พุช', () => {
  it('ต่อ utm และเก็บ #fragment ไว้ท้าย', () => {
    expect(withPushUtm('/v2#today-fortune', 'daily_fortune')).toBe('/v2?utm_source=push&utm_medium=web_push&utm_campaign=daily_fortune#today-fortune')
    expect(withPushUtm('/v2/x?a=1', 'good_day')).toBe('/v2/x?a=1&utm_source=push&utm_medium=web_push&utm_campaign=good_day')
  })
  it('พุชทุกแบบมีชื่อของตัวเอง', () => {
    expect(buildDailyFortunePayload(false).url).toContain('utm_campaign=daily_fortune#')
    expect(buildDailyFortunePayload(true).url).toContain('utm_campaign=daily_fortune_avoid#')
    expect(buildManifestPayload().url).toContain('utm_campaign=manifest_morning')
    expect(buildReminderPayload({ date: '2026-12-10', yamLabel: 'ยาม', window: '07:00-09:00' }).url).toContain('utm_campaign=yam_reminder')
    expect(code('pages/api/cron/calendar-days.ts')).toContain('withPushUtm(shown.url, kind)')
  })
})
