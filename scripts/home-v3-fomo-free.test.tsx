// @vitest-environment jsdom
// Home v3 slice 4 — FOMO from the free daily use (Figma FOMO page notes 01 and 12; plan revision 0.7).
//
// Pins: a FREE member with today's free use unspent sees the orange เซียมซี strip (ahead of the green streak)
// and ฟรีวันนี้ on pinned favourites that share the pool, never on เซียมซี while the strip says it; PLUS, PRO,
// a spent use, an unknown tier or a failed read show none; the numbers are the entitlements the account
// screen reads, and home never spends.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

vi.mock('next/image', () => ({ default: () => null }))
vi.mock('next/link', () => ({ default: ({ href, children, className, 'data-testid': tid }: { href: string; children: React.ReactNode; className?: string; 'data-testid'?: string }) => (
  <a href={href} className={className} data-testid={tid}>{children}</a>
) }))
vi.mock('@/lib/analytics/track', () => ({ track: () => ({ ok: true }) }))

import { FREE_POOL_KEYS, freeBadgeKeys, freeUseToday, stripMessage, siamsiText, siamsiPill, freeTodayBadge } from '@/features/v2-home/fomo-free'
import { useHomeFreeUse } from '@/features/v2-home/hooks/useHomeFreeUse'
import { SiamsiFreeLine } from '@/features/v2-home/components/SiamsiFreeLine'
import { ShortcutBar } from '@/features/v2-home/components/ShortcutBar'
import { FAVOURITE_CATALOG, FAVOURITE_KEY } from '@/features/v2-home/shortcuts'

const ROOT = process.cwd()
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8')
const ent = (tier: string, used: number, limit: number) => ({ tier, quota: { card: { used, limit } } }) as never

describe('home v3 slice 4 — the rules', () => {
  it('a FREE member with the day\'s use unspent: free today', () => {
    expect(freeUseToday(ent('free', 0, 1))).toBe(true)
  })
  it('spent, PLUS or PRO: not free today', () => {
    expect(freeUseToday(ent('free', 1, 1))).toBe(false)
    expect(freeUseToday(ent('plus', 0, 10))).toBe(false)
    expect(freeUseToday(ent('pro', 0, 20))).toBe(false)
    expect(freeUseToday(ent('free', 0, 0))).toBe(false)
  })
  it('unknown tier, missing or malformed quota, failed read: unknown, so nothing shows', () => {
    expect(freeUseToday(null)).toBeNull()
    expect(freeUseToday({ quota: { card: { used: 0, limit: 1 } } } as never)).toBeNull()
    expect(freeUseToday({ tier: 'free' } as never)).toBeNull()
    expect(freeUseToday({ tier: 'free', quota: { card: { used: 'x', limit: 1 } } } as never)).toBeNull()
    expect(stripMessage(null, null)).toBeNull()
    expect(freeBadgeKeys(null, null)).toEqual([])
  })
  it('the strip shows one message, orange before green', () => {
    expect(stripMessage(true, 3)).toBe('siamsi')
    expect(stripMessage(false, 3)).toBe('streak')
    expect(stripMessage(null, 3)).toBe('streak')
    expect(stripMessage(false, null)).toBeNull()
  })
  it('the badge goes on the pool, minus เซียมซี while the strip says it', () => {
    expect(FREE_POOL_KEYS).toEqual(['sian', 'oracle', 'spirit', 'phone'])
    expect(freeBadgeKeys(true, 'siamsi')).toEqual(['oracle', 'spirit', 'phone'])
    expect(freeBadgeKeys(true, 'streak')).toEqual(['sian', 'oracle', 'spirit', 'phone'])
    expect(freeBadgeKeys(false, 'streak')).toEqual([])
    // every pool key is a real favourite, and each one's page states the shared free use
    for (const k of FREE_POOL_KEYS) expect(FAVOURITE_CATALOG.some((f) => f.key === k)).toBe(true)
  })
  it('the wording is the design\'s', () => {
    expect(siamsiText).toBe('เซียมซีฟรีของวันนี้ยังไม่ได้เสี่ยง')
    expect(siamsiPill).toBe('หมดเที่ยงคืน')
    expect(freeTodayBadge).toBe('ฟรีวันนี้')
  })
})

describe('home v3 slice 4 — the strip and the badge', () => {
  afterEach(() => { cleanup(); window.localStorage.clear() })

  it('the orange strip opens เซียมซีโป๊ยเซียน', () => {
    render(<SiamsiFreeLine />)
    const line = screen.getByTestId('home-fomo-siamsi')
    expect(line.textContent).toBe('เซียมซีฟรีของวันนี้ยังไม่ได้เสี่ยงหมดเที่ยงคืน')
    expect(line.getAttribute('href')).toBe('/v2/fortune/sage')
    expect(src('features/v2-home/components/SiamsiFreeLine.tsx')).toMatch(/<FomoStrip tone="time" /)
  })

  it('ฟรีวันนี้ shows on the pinned favourites it is given, and nowhere else', async () => {
    window.localStorage.setItem(FAVOURITE_KEY, JSON.stringify(['sian', 'love', 'oracle', 'phone']))
    render(<ShortcutBar freeKeys={['oracle', 'spirit', 'phone']} />)
    await screen.findByTestId('home-fav-0')
    expect(screen.queryByTestId('home-fav-free-0')).toBeNull() // เซียมซี: the strip says it
    expect(screen.queryByTestId('home-fav-free-1')).toBeNull() // ดูดวงคู่: not in the pool
    expect(screen.getByTestId('home-fav-free-2').textContent).toBe('ฟรีวันนี้')
    expect(screen.getByTestId('home-fav-free-3').textContent).toBe('ฟรีวันนี้')
  })

  it('without freeKeys the box is round 1\'s', async () => {
    window.localStorage.setItem(FAVOURITE_KEY, JSON.stringify(['oracle']))
    render(<ShortcutBar />)
    await screen.findByTestId('home-fav-0')
    expect(screen.queryByTestId('home-fav-free-0')).toBeNull()
  })

  it('home picks one strip message and badges what the strip is not saying', () => {
    const s = src('features/v2-home/components/V2HomeScreen.tsx')
    expect(s).toMatch(/const strip = stripMessage\(freeToday, qiFomo\?\.streak, goal\)/)
    expect(s).toMatch(/\{strip === 'siamsi' \? <SiamsiFreeLine \/> : strip === 'streak'/)
    expect(s).toMatch(/<ShortcutBar freeKeys=\{freeBadgeKeys\(freeToday, strip\)\} \/>/)
  })
})

describe('home v3 slice 4 — the entitlements read', () => {
  let answer: { ok: boolean; body: unknown }
  const urls: string[] = []
  beforeEach(() => {
    urls.length = 0
    vi.stubGlobal('fetch', vi.fn(async (url: string) => { urls.push(String(url)); return { ok: answer.ok, status: answer.ok ? 200 : 502, json: async () => answer.body } }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('reads the account screen\'s source, and nothing that spends', async () => {
    answer = { ok: true, body: { tier: 'free', quota: { card: { used: 0, limit: 1 } } } }
    const { result } = renderHook(() => useHomeFreeUse(true))
    await waitFor(() => expect(result.current).toBe(true))
    expect(urls).toEqual(['/api/qi-entitlements'])
    expect(src('features/v2-home/hooks/useHomeFreeUse.ts')).not.toMatch(/qi-spend|method:\s*['"]POST/)
    expect(src('features/v2-account/components/AccountScreen.tsx')).toMatch(/qi-entitlements/)
  })

  it('a failed read: unknown', async () => {
    answer = { ok: false, body: {} }
    const { result } = renderHook(() => useHomeFreeUse(true))
    await waitFor(() => expect(result.current).toBeNull())
  })

  it('waits for the user row', () => {
    renderHook(() => useHomeFreeUse(false))
    expect(urls).toEqual([])
  })
})
