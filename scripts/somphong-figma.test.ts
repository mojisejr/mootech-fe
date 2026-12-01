// ดวงสมพงศ์ on home and the compat page background, as Figma draws them (2026-12-02, owner: "เอาให้เป๊ะ").
// Figma "Mumate app V3": Home — UX v3 55755:915 (section 55755:1040, love 55755:1054, colleague 55755:1060) and the
// compat page 480:4549. Numbers are Figma's; see features/v2-home/somphong-figma.ts for how they were read.
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { COLLEAGUE, COLLEAGUE_GROUP, FIRE_MOTION, HEART_MOTION, LOVE_FIRE, LOVE_GROUP, LOVE_WOOD, WOOD_MOTION, keyframes, somphongMotionCss } from '@/features/v2-home/somphong-figma'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('cards: Figma placement', () => {
  it('the groups sit where Figma puts them', () => {
    expect(LOVE_GROUP).toEqual({ width: 193, height: 139, centerOffset: -5.75, top: 59 })
    expect(COLLEAGUE_GROUP).toEqual({ width: 201, height: 150.32, centerOffset: 3.25, top: 49 })
  })

  it('the colleague card has Figma\'s seven, in Figma\'s paint order', () => {
    expect(COLLEAGUE.map((c) => c.name)).toEqual(['04_เถาะ-ไฟ', '04_เถาะ-ไม้', '05_มะโรง-ดิน', '05_มะโรง-ไม้', '06_มะเส็ง-ทอง', '06_มะเส็ง-ไฟ', '06_มะเส็ง-ดิน'])
    for (const c of COLLEAGUE) {
      expect(existsSync(join(process.cwd(), 'public/images/v2/characters', `${c.name}.webp`))).toBe(true)
      expect(c.height / c.width).toBeCloseTo(1506 / 1087, 2) // Figma's image box aspect
    }
  })

  it('the love card uses Figma\'s flame-holding ชวด-ไฟ, and both rats keep Figma\'s turn', () => {
    expect(existsSync(join(process.cwd(), 'public/images/v2/zone3/rat-fire-flame.webp'))).toBe(true)
    expect(LOVE_WOOD.inner.matrix).toBe('matrix(0.992372, 0.123278, -0.123278, 0.992372, 0, 0)')
    expect(LOVE_FIRE.inner.matrix).toBe('matrix(-0.988857, 0.148869, 0.148518, 0.98891, 0, 0)')
    const home = src('features/v2-home/components/V2HomeScreen.tsx')
    expect(home).toContain('/images/v2/zone3/rat-fire-flame.webp')
    expect(home).not.toContain("charSrc('01_ชวด-ไฟ')")
  })
})

describe('cards: Figma motion', () => {
  it('the rats lean toward the heart: ไม้ (right) −3° and 5px left, ไฟ (left) +3° and 5px right', () => {
    expect(WOOD_MOTION.rotate!.values[1]).toBeCloseTo(-3, 1)
    expect(WOOD_MOTION.tx!.values[1]).toBe(-5)
    expect(FIRE_MOTION.rotate!.values[1]).toBeCloseTo(3, 1)
    expect(FIRE_MOTION.tx!.values[1]).toBe(5)
    expect(WOOD_MOTION.ty!.times).toEqual([0, 0.45, 1])
  })

  it('the heart beats twice per loop', () => {
    expect(HEART_MOTION.scale!.values).toEqual([1, 1.2, 1, 1.15, 1, 1])
    expect(HEART_MOTION.scale!.times).toEqual([0, 0.15, 0.3, 0.5, 0.65, 1])
  })

  it('keyframes carry each segment\'s own curve, and none on the last step', () => {
    const k = keyframes('t', 'scale', HEART_MOTION.scale!)
    expect(k).toBe('@keyframes t{0%{scale:1;animation-timing-function:cubic-bezier(0.34,1.56,0.64,1)}15%{scale:1.2;animation-timing-function:cubic-bezier(0.45,0,0.55,1)}30%{scale:1;animation-timing-function:cubic-bezier(0.34,1.56,0.64,1)}50%{scale:1.15;animation-timing-function:cubic-bezier(0.45,0,0.55,1)}65%{scale:1;animation-timing-function:cubic-bezier(0.45,0,0.55,1)}100%{scale:1}}')
  })

  it('every colleague mascot fades in at its own time inside the same 2 s loop', () => {
    const starts = COLLEAGUE.map((c) => c.motion.opacity!.times[1])
    expect(starts).toEqual([0.05, 0.125, 0.2, 0.275, 0.35, 0.425, 0.5])
    const css = somphongMotionCss()
    expect(css).toContain('.z3-col-6{animation-name:z3-col-6-opacity,z3-col-6-rotate,z3-col-6-scale,z3-col-6-ty;animation-duration:2s')
    expect(css).toMatch(/@media\(prefers-reduced-motion:reduce\)\{[^}]*\.z3-col-6\{animation:none!important;opacity:1;scale:1;rotate:0deg;translate:0 0\}/)
  })
})

describe('section and compat page backgrounds', () => {
  it('home: Figma\'s sky, a straight top edge, two mounds at the bottom, one set of circles per card', () => {
    const home = src('features/v2-home/components/V2HomeScreen.tsx')
    expect(home).toContain('/images/v2/zone3/somphong-bg.jpg')
    expect(home).toContain('<SomphongMound fill="#F9F4F0" flipped className="-bottom-4" />')
    expect(home).toContain('<SomphongMound fill="#FFFFFF" className="-bottom-[13px]" />')
    expect(home).not.toContain('top-0 -scale-y-100')
    expect(home).not.toContain('left-[130px]')
    for (const c of ['pink', 'purple']) expect(src(`public/images/v2/zone3/radial-group-${c}.svg`).match(/<circle/g)).toHaveLength(4)
  })

  it('compat: two image layers on a white page, white solid from the middle of the box', () => {
    const s = src('features/v2-service/components/CompatibilityScreen.tsx')
    const back = s.indexOf('/images/v2/bg/BG01-back.jpg'), front = s.indexOf('/images/v2/bg/BG01.png')
    expect(back).toBeGreaterThan(0)
    expect(front).toBeGreaterThan(back)
    expect(s).toContain('bg-gradient-to-b from-white/0 to-white to-[50.131%]')
    expect(s).toContain('data-matching-type={c.matchingType} className="relative min-h-screen w-full overflow-x-hidden bg-white font-ibm"')
  })
})
