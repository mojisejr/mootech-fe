// features/v2-home/somphong-figma.ts — the ดวงสมพงศ์ cards' mascots, as Figma draws and animates them.
//
// Source: Figma "Mumate app V3", Home — UX v3 (55755:915), love group 55755:1054 and colleague group 55755:1060
// (component 356:85xx), read with get_design_context and get_motion_context on 2026-12-02.
//
// PLACEMENT. Figma places each character as a 1087×1506 image with transparent margins inside a fixed box. The
// app's character files (public/images/v2/characters) are the same art cropped tight, so each `img` rectangle
// below is where that tight art lands inside the Figma box — measured from the alpha bounds of the Figma image
// and of the app file. 01_ชวด-ไฟ is the one exception: Figma's art holds a flame and the app's file does not,
// so the love card uses zone3/rat-fire-flame.webp, cut from the Figma image.
//
// MOTION. Every value, time and curve is Figma's 2-second loop. Each animated property is its own CSS animation
// on the individual transform properties (`translate`, `rotate`, `scale`), so tracks with different keyframe
// times do not have to be merged. A track's curve applies to each segment, as motion.dev's `ease` array does.

export type Ease = readonly [number, number, number, number]
export type Track = { values: readonly number[]; times: readonly number[]; ease: Ease | readonly Ease[] }
type Prop = 'opacity' | 'rotate' | 'scale' | 'tx' | 'ty'

const IO: Ease = [0.45, 0, 0.55, 1]
const SOFT: Ease = [0.5, 0, 0.5, 1]
const POP: Ease = [0.34, 1.56, 0.64, 1]
const DEG = 180 / Math.PI

/** A box in px inside its group, and the art's rectangle in px inside that box. */
export type Placed = { left: number; top: number; width: number; height: number; img: { left: number; top: number; width: number; height: number } }

// ── love: 193×139 group at left calc(50% − 5.75px), top 59 ───────────────────────────────────────────────
export const LOVE_GROUP = { width: 193, height: 139, centerOffset: -5.75, top: 59 }
export const LOVE_HEART = { left: 92.56, top: 29.78, size: 26.83 }
/** 01_ชวด-ไม้: wrapper 88.70×102.63; inside it a 77.74×93.76 rounded-24 clip turned by Figma's matrix (7.08°). */
export const LOVE_WOOD = {
  wrapper: { left: 104.3, top: 9.77, width: 88.7, height: 102.63 },
  inner: { width: 77.74, height: 93.76, radius: 24, matrix: 'matrix(0.992372, 0.123278, -0.123278, 0.992372, 0, 0)' },
  img: { left: 0.85, top: 0.98, width: 76.11, height: 91.89 },
}
/** 01_ชวด-ไฟ: wrapper 107.15×136.20; inside it 89.70×124.22, mirrored and turned by Figma's matrix (8.56°). */
export const LOVE_FIRE = {
  wrapper: { left: 0, top: 0, width: 107.15, height: 136.2 },
  inner: { width: 89.7, height: 124.22, matrix: 'matrix(-0.988857, 0.148869, 0.148518, 0.98891, 0, 0)' },
  img: { left: 4.46, top: 14.1, width: 75.43, height: 88.59 },
}

export const HEART_MOTION: Partial<Record<Prop, Track>> = {
  scale: { values: [1, 1.2, 1, 1.15, 1, 1], times: [0, 0.15, 0.3, 0.5, 0.65, 1], ease: [POP, IO, POP, IO, IO] },
  ty: { values: [0, -5, 0], times: [0, 0.5, 1], ease: IO },
}
/** The rats lean toward the heart: ไม้ (right) turns −3° and moves 5px left, ไฟ (left) +3° and 5px right. */
const ratMotion = (dir: 1 | -1): Partial<Record<Prop, Track>> => ({
  rotate: { values: [0, dir * 0.05236 * DEG, 0, 0], times: [0, 0.4, 0.8, 1], ease: IO },
  tx: { values: [0, dir * 5, 0, 0], times: [0, 0.4, 0.8, 1], ease: IO },
  ty: { values: [0, -4, 0], times: [0, 0.45, 1], ease: IO },
})
export const WOOD_MOTION = ratMotion(-1)
export const FIRE_MOTION = ratMotion(1)

// ── colleague: 201×150.32 group at left calc(50% + 3.25px), top 49; Figma's paint order ─────────────────────
export const COLLEAGUE_GROUP = { width: 201, height: 150.32, centerOffset: 3.25, top: 49 }

const pop = (o: number[], r: number[], s: number[], y: number[], rv: number[], yv: number[], yEase: readonly Ease[], rEase: readonly Ease[] = [SOFT, IO, IO, IO]): Partial<Record<Prop, Track>> => ({
  opacity: { values: [0, 0, 1, 1], times: o, ease: [SOFT, IO, SOFT] },
  rotate: { values: rv, times: r, ease: rEase },
  scale: { values: [0.85, 0.85, 1, 1], times: s, ease: [SOFT, POP, IO] },
  ty: { values: yv, times: y, ease: yEase },
})
const Y4: readonly Ease[] = [SOFT, POP, IO, IO]

export const COLLEAGUE: ReadonlyArray<Placed & { name: string; motion: Partial<Record<Prop, Track>> }> = [
  { name: '04_เถาะ-ไฟ', left: 2.65, top: 11.01, width: 77.26, height: 107.05, img: { left: 4.05, top: 9.6, width: 69.3, height: 78.9 },
    motion: pop([0, 0.05, 0.175, 1], [0, 0.2, 0.5, 0.8, 1], [0, 0.05, 0.2, 1], [0, 0.05, 0.2, 0.5, 1], [0, 0, -2, 1, 0], [15, 15, 0, -4, 0], Y4) },
  { name: '04_เถาะ-ไม้', left: 113.69, top: 6.26, width: 77.43, height: 107.27, img: { left: 5.98, top: 9.62, width: 64.53, height: 79.16 },
    motion: pop([0, 0.125, 0.25, 1], [0, 0.275, 0.575, 0.875, 1], [0, 0.125, 0.275, 1], [0, 0.125, 0.275, 0.55, 1], [0, 0, 3, -1.5, 0], [15, 15, 0, -6, 0], Y4) },
  { name: '05_มะโรง-ดิน', left: 65.67, top: 0, width: 77.32, height: 107.13, img: { left: 7.4, top: 12.8, width: 60.61, height: 75.93 },
    motion: pop([0, 0.2, 0.325, 1], [0, 0.35, 0.65, 0.8, 1], [0, 0.2, 0.35, 1], [0, 0.2, 0.35, 0.6, 1], [0, 0, -4, 2, 0], [15, 15, 0, -8, 0], Y4) },
  { name: '05_มะโรง-ไม้', left: 41.18, top: 43.15, width: 77.34, height: 107.16, img: { left: 7.4, top: 12.88, width: 60.62, height: 75.71 },
    motion: pop([0, 0.275, 0.4, 1], [0, 0.425, 0.5, 0.875, 1], [0, 0.275, 0.425, 1], [0, 0.275, 0.425, 0.5, 1], [0, 0, 2, -1, 0], [15, 15, 0, -4, 0], Y4) },
  { name: '06_มะเส็ง-ทอง', left: 89.59, top: 43.27, width: 77.26, height: 107.05, img: { left: 4.82, top: 17.84, width: 58.87, height: 70.65 },
    motion: pop([0, 0.35, 0.475, 1], [0, 0.5, 0.575, 0.8, 1], [0, 0.35, 0.5, 1], [0, 0.35, 0.5, 0.55, 1], [0, 0, -3, 1.5, 0], [15, 15, 0, -6, 0], Y4) },
  { name: '06_มะเส็ง-ไฟ', left: 131.15, top: 53.54, width: 69.85, height: 96.77, img: { left: 8.87, top: 16.13, width: 48.79, height: 63.94 },
    motion: pop([0, 0.425, 0.55, 1], [0, 0.575, 0.65, 0.875, 1], [0, 0.425, 0.575, 1], [0, 0.425, 0.575, 0.6, 1], [0, 0, 4, -2, 0], [15, 15, 0, -8, 0], Y4) },
  { name: '06_มะเส็ง-ดิน', left: 0, top: 53.52, width: 69.85, height: 96.77, img: { left: 8.87, top: 16.13, width: 48.71, height: 63.87 },
    motion: pop([0, 0.5, 0.625, 1], [0, 0.5, 0.65, 0.8, 1], [0, 0.5, 0.65, 1], [0, 0.5, 0.65, 1], [0, -2, 0, 1, 0], [15, -4, 0, 0], [IO, POP, IO], [IO, SOFT, IO, IO]) },
]

// ── CSS ─────────────────────────────────────────────────────────────────────────────────────────────────────
const cssValue = (p: Prop, v: number): string => {
  const n = +v.toFixed(4)
  if (p === 'opacity') return `opacity:${n}`
  if (p === 'scale') return `scale:${n}`
  if (p === 'rotate') return `rotate:${n}deg`
  if (p === 'tx') return `translate:${n}px 0`
  return `translate:0 ${n}px`
}
const bezier = (e: Ease) => `cubic-bezier(${e.join(',')})`

/** One @keyframes block for one track. Each segment carries the curve that Figma gives it. */
export function keyframes(name: string, prop: Prop, t: Track): string {
  const eases = Array.isArray(t.ease[0]) ? (t.ease as readonly Ease[]) : null
  const steps = t.times.map((time, i) => {
    const e = i < t.times.length - 1 ? bezier(eases ? eases[i] : (t.ease as Ease)) : null
    return `${+(time * 100).toFixed(3)}%{${cssValue(prop, t.values[i])}${e ? `;animation-timing-function:${e}` : ''}}`
  })
  return `@keyframes ${name}{${steps.join('')}}`
}

/** The class `cls` runs every track in `motion` (props in `only`, when given) as one 2 s loop. */
export function motionCss(cls: string, motion: Partial<Record<Prop, Track>>, only?: readonly Prop[]): string {
  const props = (Object.keys(motion) as Prop[]).filter((p) => !only || only.includes(p))
  const names = props.map((p) => `${cls}-${p}`)
  return props.map((p, i) => keyframes(names[i], p, motion[p]!)).join('')
    + `.${cls}{animation-name:${names.join(',')};animation-duration:2s;animation-iteration-count:infinite;animation-timing-function:linear}`
}

/** Every keyframe and class the two cards use, with the reduced-motion rest state (the art as Figma draws it). */
export function somphongMotionCss(): string {
  const classes = ['z3-heart', 'z3-wood-x', 'z3-wood', 'z3-fire-x', 'z3-fire', ...COLLEAGUE.map((_, i) => `z3-col-${i}`)]
  return [
    motionCss('z3-heart', HEART_MOTION),
    motionCss('z3-wood-x', WOOD_MOTION, ['tx']),
    motionCss('z3-wood', WOOD_MOTION, ['rotate', 'ty']),
    motionCss('z3-fire-x', FIRE_MOTION, ['tx']),
    motionCss('z3-fire', FIRE_MOTION, ['rotate', 'ty']),
    ...COLLEAGUE.map((c, i) => motionCss(`z3-col-${i}`, c.motion)),
    `@media(prefers-reduced-motion:reduce){${classes.map((c) => `.${c}`).join(',')}{animation:none!important;opacity:1;scale:1;rotate:0deg;translate:0 0}}`,
  ].join('\n')
}
