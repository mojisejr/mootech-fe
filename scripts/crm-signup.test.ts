// New member → the team's Discord line and where they came from; app opens once a day. All closed until switched on.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/db', () => ({ db: { execute: vi.fn(async () => []) } }))
import { afterSignup } from '@/lib/crm/after-signup'
import { cleanReferrer, cleanTag, decodeFirstSource, encodeFirstSource, firstSourceOf } from '@/lib/crm/first-source'
import { PRIVACY_POLICY } from '@/constants/privacy-policy'
import { clearSeen, keepFirstSource, recordAppOpen, saveFirstSource } from '@/lib/crm/member-trace'
import { safeName, sendSignupNotice, signupLine, webhookOf } from '@/lib/crm/signup-notice'
import handler from '@/pages/api/v2/first-source'

const NOW = new Date('2026-12-31T07:32:00Z')
const HOOK = 'https://discord.com/api/webhooks/1/abc'
const fb = { source: 'facebook', medium: 'ads', campaign: 'new_year', referrer: null }
const cookies = { 'mumate-src': encodeFirstSource(fb) }
beforeEach(() => { vi.stubEnv('NEXTAUTH_URL', 'https://bazichart.mumate.co'); clearSeen() })
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('first source', () => {
  it('keeps short plain tags and drops the rest', () => {
    expect(cleanTag(' Facebook ')).toBe('facebook')
    expect(cleanTag('new year')).toBe('new-year')
    for (const bad of ['a@b.co', '0812345678', '<b>', 'ก', 'x'.repeat(41), '', null, ['a']]) expect(cleanTag(bad)).toBeNull()
  })
  it('names the sending site, never ourselves or a sign-in page', () => {
    expect(cleanReferrer('https://www.tiktok.com/@x?secret=1')).toBe('tiktok.com')
    for (const own of ['https://bazichart.mumate.co/v2', 'https://access.line.me/x', 'https://accounts.google.com/', 'nonsense', '']) expect(cleanReferrer(own)).toBeNull()
  })
  it('survives the cookie and re-checks an edited one', () => {
    expect(decodeFirstSource(encodeFirstSource(fb))).toEqual(fb)
    expect(decodeFirstSource(encodeURIComponent('<b>|x|y|evil host'))).toBeNull()
    expect(decodeFirstSource('%E0%A4%A')).toBeNull()
    expect(firstSourceOf({ utm_medium: 'ads' })).toBeNull()
  })
})

describe('POST /api/v2/first-source', () => {
  const call = (o: { cookie?: string; cookies?: Record<string, string>; body?: unknown }) => {
    const headers: Record<string, unknown> = {}
    const res: any = { setHeader: (k: string, v: unknown) => { headers[k] = v }, status: (n: number) => { res.code = n; return res }, end: () => res, json: () => res }
    handler({ method: 'POST', headers: { cookie: o.cookie }, cookies: o.cookies ?? {}, body: o.body ?? { utm_source: 'facebook' } } as any, res)
    return [res.code, headers['Set-Cookie']]
  }
  it('sets nothing on production until opened, nor over a first answer, nor for a visitor who said no', () => {
    expect(call({})).toEqual([204, undefined])
    vi.stubEnv('MEMBER_TRACE_OPEN', 'on')
    expect(call({})[1]).toMatch(/^mumate-src=facebook%7C%7C%7C; Path=\/; Max-Age=2592000; HttpOnly; SameSite=Lax/)
    expect(call({ cookies })).toEqual([204, undefined])
    expect(call({ cookie: 'mumate-ca=0' })).toEqual([204, undefined])
  })
})

describe('after a sign-up', () => {
  const m = { userId: 'u1', name: 'ฟ้า', provider: 'LINE' }
  it('says nothing on production while closed, even with the webhook on the server', async () => {
    vi.stubEnv('SIGNUP_DISCORD_WEBHOOK', HOOK)
    const send = vi.fn(async () => true)
    await afterSignup(m, { send, now: NOW }); expect(send).not.toHaveBeenCalled()
    vi.stubEnv('SIGNUP_NOTICE_OPEN', 'on')
    await afterSignup(m, { send, now: NOW }); expect(send).toHaveBeenCalledWith('🌱 สมัครใหม่ **ฟ้า** · LINE · 14:32 น.')
  })
  it('never throws into the sign-up', async () => {
    vi.stubEnv('SIGNUP_NOTICE_OPEN', 'on'); vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(afterSignup(m, { send: async () => { throw new Error('x') } })).resolves.toBeUndefined()
  })
})

describe('where they came from, once the policy is accepted', () => {
  it('is kept only when open, and never for a member who switched analytics off', async () => {
    const execute = vi.fn(async () => [])
    const go = (cookie = '', c: Record<string, string> = cookies) => keepFirstSource('u1', { cookies: c, headers: { cookie } }, { execute } as any)
    await go(); expect(execute).toHaveBeenCalledTimes(0)
    vi.stubEnv('MEMBER_TRACE_OPEN', 'on')
    await go('mumate-ca=0'); await go('', {}); expect(execute).toHaveBeenCalledTimes(0)
    await go(); expect(execute).toHaveBeenCalledTimes(1)
  })
  it('the policy and the switch both say what is recorded', () => {
    const text = JSON.stringify(PRIVACY_POLICY)
    for (const w of ['ช่องทางที่มา', 'วันที่เปิดแอป', 'ระบบดูแลลูกค้า (CRM)', 'เป็นรายบุคคล']) expect(text).toContain(w)
  })
})

describe('the Discord line', () => {
  it('makes a hostile name harmless', () => {
    expect(safeName('**@everyone** <@1>')).toBe('\\*\\*\\@everyone\\*\\* \\<\\@1\\>')
    for (const hide of ['a@b.co', '081-234-5678', 'https://x.co', 'discord.gg/x']) expect(safeName(hide)).toBe('ไม่แสดงชื่อ')
    expect(safeName(' \n ')).toBe('ไม่มีชื่อ')
    expect(signupLine({ name: 'A', provider: 'google' }, NOW)).toContain('**A** · Google')
  })
  it('posts only to Discord, without mentions, waits out one rate limit, and never logs the address', async () => {
    expect(webhookOf({ SIGNUP_DISCORD_WEBHOOK: 'https://evil.co/api/webhooks/1/a' })).toBeNull()
    expect(webhookOf({ SIGNUP_DISCORD_WEBHOOK: HOOK })).toBe(HOOK)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const ok = vi.fn().mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '0' } })).mockResolvedValueOnce(new Response(null, { status: 204 }))
    expect(await sendSignupNotice('x', HOOK, ok as any)).toBe(true)
    expect(JSON.parse(ok.mock.calls[0][1].body).allowed_mentions).toEqual({ parse: [] })
    expect(await sendSignupNotice('x', HOOK, vi.fn().mockRejectedValue(new Error(HOOK)) as any)).toBe(false)
    expect(JSON.stringify(warn.mock.calls)).not.toContain('webhooks')
    expect(await sendSignupNotice('x', null)).toBe(false)
  })
})

describe('app opens', () => {
  it('writes once per member per Bangkok day, only when open and allowed, and tries again after a failure', async () => {
    const execute = vi.fn(async () => [])
    const go = (id: string, cookie = '', at = NOW, accepted: string | null = PRIVACY_POLICY.version) => recordAppOpen(id, accepted, cookie, at, { execute } as any)
    await go('u1'); expect(execute).toHaveBeenCalledTimes(0)
    vi.stubEnv('MEMBER_TRACE_OPEN', 'on')
    await go('u1', 'mumate-ca=0'); await go('u1', '', NOW, '2026-10.1'); await go('u1', '', NOW, null); expect(execute).toHaveBeenCalledTimes(0)
    await go('u1'); await go('u1'); expect(execute).toHaveBeenCalledTimes(1)
    await go('u2'); await go('u1', '', new Date('2026-12-31T17:00:00Z')); expect(execute).toHaveBeenCalledTimes(3) // 00:00 ไทย
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    execute.mockRejectedValueOnce(new Error('no table'))
    await go('u3'); await go('u3'); expect(execute).toHaveBeenCalledTimes(5)
    await expect(saveFirstSource('u', fb, { execute: vi.fn().mockRejectedValue(new Error('x')) } as any)).resolves.toBeUndefined()
  })
})
