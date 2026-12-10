// features/v2-home/components/V2HomeScreen.tsx — MuMate v2 logged-in HOME (slice-2, scope B: shell-first).
//
// PRESENTATIONAL — takes { greeting, mascotCharacter, onLogout } as props so goo's /v2 index wires the
// hooks (useV2Home / useV2Logout / useMascotFromCompute → 01.webp fallback) with zero file conflict.
// Layout = EVERY section per Figma node 333-6545 (won't be re-torn later); FEATURE content is
// placeholder/empty-state (scope B). Key invariants: BG CONTINUOUS through the full scroll (no seam),
// responsive @393 + no breakage / safe-area / long scroll.
import { useRef, useState, type MouseEvent } from 'react'
import { track } from '@/lib/analytics/track'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { formatThaiLongDate } from '@/utils/formate-date-thai'
import { HabitCard } from './sections/HabitCard'
import { Reveal } from '@/features/v2-shell/components/Reveal'
import { CalendarMenu } from './CalendarMenu'
import { hrefById, type ServiceId } from '@/features/v2-service/services'
import { GuideCard } from '@/features/v2-guide/GuideCard'
import { HeaderTools } from '@/features/v2-shell/components/AppHeader'
import type { UpgradeOfferView } from '@/features/v2-shell/components/UpgradeOfferTag'
import type { LimitedOffer } from '../limited-offer'
import type { MembershipLike } from '@/features/v2-shell/header-badge'
import { TopBarBell } from '@/features/v2-shell/components/TopBarBell'
import { HomeFortuneCard, gradeFill } from './HomeFortuneCard'
import { opensTodayLine } from '../fomo-opens'
import { FriendFomoRow } from '@/features/v2-friends/components/FriendFomoRow'
import { FRIENDS_OPENED_STYLE, friendsOpenedParts, lookBackHref, ranWithMeParts, type FriendsOpenedToday, type RanWithMeView } from '@/features/v2-friends/in-app'
import { dayShare, shareNote } from '../fortune-share'
import { shareAsInvite } from '@/lib/v2/share-invite'
import { useDayColors } from '../hooks/useDayColors'
import { type DayCard } from '../fortune-week'
import type { FeCalcInput } from '@/lib/bazi-bridge/input'
import { chartChips } from '../fortune-colors'
import { Spinner } from '@/features/v2-shell/components/Spinner'
import { InstallPromptSheet } from './InstallPromptSheet'
import { PromoCarousel } from './PromoCarousel'
import { ShortcutBar } from './ShortcutBar'
import { CheckinStreakLine } from './CheckinStreakLine'
import { SiamsiFreeLine } from './SiamsiFreeLine'
import { ElementGoalLine } from './ElementGoalLine'
import { elementGoal } from '../fomo-goal'
import type { MissionGoals } from '@/features/v2-qi/qi-model'
import { freeBadgeKeys, stripMessage } from '../fomo-free'
import { greetingNameClass } from '../greeting-name'
import type { QiFomo } from '../fomo-qi'
import { QiChip } from './QiChip'
import { COLLEAGUE, COLLEAGUE_GROUP, LOVE_FIRE, LOVE_GROUP, LOVE_HEART, LOVE_WOOD, somphongMotionCss } from '../somphong-figma'

// Zone 1 daily-fortune (bazi /api/home). goo wires useHomeFortune() → this shape; I compose against it.
export type DailyFortune = {
  percent: number // 0–100 → ring fill
  grade: string // gradeForPercent(percent) — goo
  verdict: 'good' | 'neutral' | 'caution' // → ring colour (green / yellow / orange)
  headline: string // summaryHeadline → message
  date: string // fortune.date
  best: { text: string } // ⭐ เหมาะกับวันนี้
  worst: { text: string } // ⚠️ ควรเลี่ยง
  /** Home v3 slice 2 — favourable elements (Thai) for "สีตามพื้นดวง"; absent/[] → that group is hidden */
  chartElements?: string[]
}

// Contract #2 (greeting element line) — goo wires useHomeElement() → this shape; I render it copy-agnostic.
// strengthLabel is the GROUND-TRUTH bazi vocab (ดิถีแข็ง/อ่อน/สมดุล — ฟีม's call 2026-07-25), NOT Figma's
// "แข็งแรง". The component renders whatever string arrives — the vocab decision lives at the data layer.
export type ElementInfo = {
  elementTh: string | null // ธาตุ e.g. "ไม้" — null = no profile/compute yet
  strengthLabel: string | null // ดิถี band — null = not computed (render element alone, drop the "·")
}

export type V2HomeScreenProps = {
  greeting: { name: string }
  /** resolved character path, or the static hero fallback (/images/v2/mascot/01.webp) — goo wires it */
  mascotCharacter: string
  onLogout: () => void
  /** Zone 1 — goo wires useHomeFortune(); null = no data yet (graceful fallback) */
  fortune: DailyFortune | null
  fortuneLoading: boolean
  /** Home v3 slice 5 — the birth input home-fortune used; the seven-day strip reads the calendar with it.
   *  Absent → no strip (the card keeps its full-date header). */
  fortunePerson?: FeCalcInput | null
  /** Contract #2 — goo wires useHomeElement(); elementTh null = no profile yet (row hidden, graceful).
   *  No loading flag: element comes from the same settled compute as the mascot (resolved before this
   *  screen mounts), so it is never "loading" here — too caught the skeleton branch as dead in prod. */
  element: ElementInfo
  /** Header contract — goo wires from UserGetById (one call, #165): the avatar image + whether to show the
   *  upgrade badge. goo DECIDES the payment rule (is_not_expired) and sends the boolean; the UI never
   *  computes it. Optional so goo's current /v2 compiles before the wire lands — the pre-wire default is
   *  "show badge + letter avatar" (a safe fallback, NOT a rule). */
  profile?: Profile
  /** Header badge input (#384). Absent / `isPaid: null` = not determined → NO pill (never the upsell).
   *  The PAGE composes this from the fetched user row, because that row is where "we could not tell" still
   *  exists — by the time the boolean profile is derived, the distinction is already gone. */
  membership?: MembershipLike | null
  /** slice 34 — the Limited time offer for THIS member (hooks/useUpgradeOffer.ts); null/absent = no อัพเกรด -50% pill */
  upgradeOffer?: LimitedOffer | null
  /** ยอดชีสำหรับชิป QI ข้างป้ายระดับ (Home v3 รอบแรก · ประชุม 24 พ.ย. ข้อ 1).
   *  undefined (ไม่ส่ง / กำลังโหลด) → บล็อกเทา · null (อ่านไม่ได้) → ไม่โชว์ชิป · number → ยอดจริง
   *  วางข้างป้ายระดับในแถวเครื่องมือ ไม่เบียดชื่อ: Structure A ให้ชื่อครองความกว้างเต็มบรรทัด (ฟีม: ชื่อห้ามตัด) */
  qi?: number | null
  /** slice 3 — the wallet's FOMO lines (features/v2-home/fomo-qi.ts); absent / null = no line */
  qiFomo?: QiFomo | null
  /** slice 4 — a FREE member's daily free use is still there (features/v2-home/fomo-free.ts); absent / null = unknown → no prompt */
  freeToday?: boolean | null
  /** slice 7 — the missions board's goals (features/v2-home/fomo-goal.ts); absent / null = unknown → no message */
  missionGoals?: Partial<MissionGoals> | null
  /** slice 10 — FOMO 02, today's count of members who opened their fortune; null/absent = no line */
  opensToday?: number | null
  /** slice 11 — FOMO 03: friends who allow it and opened today, with today's count */
  friendsOpened?: FriendsOpenedToday | null
  /** slice 11 · FOMO 04 — invite-code friends who ran ดูดวงคู่รัก on this member, not run back (null = no read) */
  ranWithMe?: RanWithMeView[] | null
  /** Per-zone data-loading flags — goo wires from useV2Home. `true` = that zone's data is not in yet →
   *  draw a GREY BLOCK, ❌ NOT the 01.webp mascot fallback (ฟีม: one clean reveal, no fallback-then-swap
   *  flicker). `profile` un-greys when the user row lands; `mascot` (+ ธาตุ) waits for the chart — they
   *  resolve at different times, hence two flags.
   *
   *  REQUIRED, and deliberately so (μุน, against goo's `loading?`). An optional loading flag fails in the
   *  one direction that costs us: a caller that forgets it renders the FALLBACK-THEN-SWAP flicker ฟีม
   *  rejected, and nothing goes red — a silent pass. Required makes "forgot to wire it" a compile error
   *  instead of a shipped flicker. It costs one line at each of the two call sites (/v2 and the preview),
   *  which is the entire price of that guarantee. */
  loading: HomeScreenLoading
}

// grey-block flags goo wires (parallel). false → the zone shows its resolved data (or safe fallback).
export type HomeScreenLoading = { profile: boolean; mascot: boolean }

// ── the grey block ────────────────────────────────────────────────────────────────────────────────
// ONE primitive for every "this zone's data is not in yet" hole, so a skeleton can never drift into
// looking like content — one grey, so a screen with two different greys can't read as two different states.
// (The hero fortune card is the exception: it loads with a spinner, not this grey — see ScoreRingCard.)
//
// It is a BLOCK, never a stand-in that resembles the real thing: ฟีม chose one clean reveal over
// fallback-then-swap, and the way a fallback sneaks back in is by looking plausible. Grey cannot.
function Skeleton({ className }: { className: string }) {
  return <span aria-hidden className={`block animate-pulse bg-v3-border-card ${className}`} />
}

// header data goo wires (parallel). pictureUrl null / onError → letter avatar.
//
// #384 — `showUpgrade: boolean` LEFT this type, and that removal IS the bug fix. The badge no longer reads a
// boolean derived from the user row, because that boolean had only two values for a question with three
// answers: on an /api/user error the hook settles with `user: null`, deriveHomeProfile answered
// `showUpgrade: true`, and a member who had paid was shown "อัพเกรด". Avatar and badge fail differently — a
// letter-avatar fallback is harmless, an upsell fallback is not — so they stopped sharing one flag.
export type Profile = { pictureUrl: string | null }
const PROFILE_FALLBACK: Profile = { pictureUrl: null }

const HERO_FALLBACK = '/images/v2/mascot/01.webp'

/** home v3 slice 28 (GA): one delegated listener counts which part of home a member taps — "คนกดตรงไหนมากแค่ไหน"
 *  (ประชุม 24 พ.ย. ข้อ 4). Only a tap that lands on a link or button counts; the area is the nearest
 *  data-track-area (a section name, never user data). Each wrapper is display:contents, so layout is untouched. */
export function homeClickArea(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null
  const hit = target.closest('a,button,[role="button"]')
  if (!hit) return null
  return hit.closest('[data-track-area]')?.getAttribute('data-track-area') ?? null
}
function trackHomeClick(e: MouseEvent<HTMLDivElement>) {
  const area = homeClickArea(e.target)
  if (area) track('home_click', { area })
}

/** slice 34: the pill goes where the popup's ซื้อเลย goes; the tap is counted apart from the popup's own buttons */
function upgradeOfferView(o: LimitedOffer | null | undefined): UpgradeOfferView | null {
  return o ? { percentOff: o.percentOff, href: o.href, onTap: () => track('promo_offer_click', { offer: o.packageCode, action: 'home_pill' }) } : null
}

export function V2HomeScreen({ greeting, mascotCharacter, fortune, fortuneLoading, fortunePerson, element, profile, membership, upgradeOffer, loading, qi, qiFomo, freeToday, missionGoals, opensToday, ranWithMe, friendsOpened }: V2HomeScreenProps) {
  // FOMO: the strip under the greeting shows one message (orange time-limited before green streak), and the
  // favourites' ฟรีวันนี้ badges skip whatever the strip is already saying (Figma FOMO page notes 01 and 12)
  const goal = elementGoal(missionGoals, qiFomo?.elementBonusReceived)
  const strip = stripMessage(freeToday, qiFomo?.streak, goal)
  return (
    // overflow-x-CLIP, not hidden alone: hidden also makes this box a vertical scroller (CSS turns the other axis to
    // auto). While a <Reveal> below waits 18px down, the box then has 18px of its own to scroll, so on an iPhone a
    // swipe moved that instead of the page — home felt stuck just after it opened (owner, 2026-12-10). `hidden` stays
    // for browsers that do not know `clip`.
    // page bg = Figma Home 333:6545 fill #F9F4F0 (v3-lemon-chiffon) — the CONTINUOUS ground the whole scroll sits on
    <div className="relative min-h-screen w-full overflow-x-hidden overflow-x-clip bg-v3-lemon-chiffon font-ibm" onClick={trackHomeClick}>
      {/* ── BG CONTINUITY: BG01 hero at the top, gradient-faded INTO bg-cream. Below the fade there is
          only the page colour, so there is no seam anywhere across the ~2229px scroll. ── */}
      {/* Figma "BG01 1": 393×365, fade rgba(249,244,240,0) @69.178% → #F9F4F0 */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[365px] select-none">
        <Image src="/images/v2/bg/BG01.png" alt="" fill priority sizes="100vw" style={{ objectFit: 'cover', objectPosition: 'top center' }} />
        <div className="absolute inset-0 bg-gradient-to-b from-[rgba(249,244,240,0)] from-[69.178%] to-v3-lemon-chiffon" />
      </div>

      {/* ── content column: 393 primary, centred + capped, safe-area top, clears the fixed nav ── */}
      <div className="relative z-10 mx-auto flex w-full max-w-md flex-col px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div data-track-area="header" className="contents"><Greeting name={greeting.name} mascotCharacter={mascotCharacter} element={element} profile={profile ?? PROFILE_FALLBACK} membership={membership} upgradeOffer={upgradeOfferView(upgradeOffer)} loading={loading} freeQi={qiFomo?.freeQi} qi={qi} /></div>
        {/* FOMO 01: the strip under the greeting, one message — เซียมซีฟรี (slice 4) before the check-in streak (slice 3) */}
        <div data-track-area="fomo_strip" className="contents">{strip === 'siamsi' ? <SiamsiFreeLine /> : strip === 'streak' && qiFomo?.streak ? <CheckinStreakLine streak={qiFomo.streak} /> : strip === 'element' && goal ? <ElementGoalLine goal={goal} /> : null}</div>
        {/* `fortuneLoading` is the WHOLE truth for this card, and that is a deliberate arrangement.
            It briefly wasn't: while the user row was in flight the hook reported loading=false with no
            fortune, so the card fell through to its empty state and announced "ยังไม่มีข้อมูลดวงวันนี้"
            over a request that had not finished. (Caught by eye at 320 in the DoD-5 strip, not by the
            machine leg — every column there was green, because a confidently wrong SENTENCE is not a
            layout defect.) I first patched it HERE, by or-ing in loading.profile. goo then fixed it at the
            source, where `user: null` stops being ambiguous between "still coming" and "errored".
            My patch is gone rather than kept as a harmless belt, and that is the point: with two places
            enforcing one rule, a regression in the hook would have been absorbed here and the gate would
            have stayed green while the source rule rotted. Verified as an arrangement, not assumed —
            removing this belt keeps the gate silent ✓, and removing goo's guard with the belt already
            gone turns it CLAIMED ✗. One owner for the rule, one tooth watching it. */}
        <div data-track-area="fortune_card" className="contents"><ScoreRingCard fortune={fortune} loading={fortuneLoading} person={fortunePerson ?? null} opensToday={opensToday ?? null} friendsOpened={friendsOpened ?? null} /></div>
        {/* ฟีเจอร์โปรดของฉัน (Home v3 · ข้อ 1): ใต้การ์ดดวงวันนี้ตามเฟรม · บล็อกเทาจนกว่าจะอ่าน storage ได้หลัง mount
            · การ์ดเส้นทางมือใหม่ตามมาข้างล่าง (เจ้าของ 2026-11-29: เก็บไว้ เลื่อนลงใต้กล่อง) */}
        <div data-track-area="shortcuts" className="contents"><ShortcutBar freeKeys={freeBadgeKeys(freeToday, strip)} /></div>
        {/* เส้นทางมือใหม่ — ไกด์สอนเล่นแบบเกม (เอ็ม 2026-10-13) */}
        <div data-track-area="guide" className="contents"><GuideCard /></div>
        {/* gafiw 2026-11-09: มานิเฟส + แบนเนอร์โปรฯ (ซินแสอยู่ในแบนเนอร์ชุดใหม่แล้ว) รวมเป็นแบนเนอร์เลื่อนอันเดียว
            · ซ่อนโหมดเซียน + เรียนอ่านดวง (ไว้ก่อน) → หน้าแรกจบที่ดวงสมพงศ์ */}
        <div data-track-area="carousel" className="contents"><PromoCarousel
          lead={[
            { key: 'manifest', node: <ManifestCard mascotCharacter={mascotCharacter} element={element} loading={loading.mascot} /> },
          ]}
        /></div>
        {/* ฟีม สไลด์ 13: โซนล่างเลื่อนขึ้นเข้ามาตอนสกรอลล์ถึง (Reveal = IO + CSS, reduced-motion → นิ่ง) */}
        <div data-track-area="somphong" className="contents"><Reveal><SomphongSection ranWithMe={ranWithMe ?? null} /></Reveal></div>
      </div>

      <div data-track-area="calendar_menu" className="contents"><CalendarMenu state="default" /></div>

      {/* #install — ป็อปอัปชวนติดตั้งแอปที่หน้าแรก (เด้งครั้งเดียว จำการปิด 7 วัน ซ่อนถ้าติดตั้งแล้ว/ติดตั้งไม่ได้) */}
      <InstallPromptSheet />
      {/* หมายเหตุ: PromoPopup ย้ายไป mount ที่ _app (ครอบทั้ง /v2 → เด้งข้ามหน้าได้) */}
    </div>
  )
}

// Greeting mascot with missing-FILE safety: a resolved character path can 404 (asset not yet in repo /
// on S3) — Next/Image onError swaps to the static hero. This is the frozen "fallback 01.webp" intent at
// the FILE level (goo's null-fallback covers "no compute"; this covers "path resolves but file missing").
function MascotImg({ src }: { src: string }) {
  const [current, setCurrent] = useState(src)
  return <Image src={current} alt="" fill sizes="28px" style={{ objectFit: 'contain' }} onError={() => setCurrent(HERO_FALLBACK)} />
}

// ── Greeting (Structure A — ฟีม 2026-07-26; greeting moved into the name line, owner 2026-11-30) ─────────
// The name must NEVER truncate (ฟีม). @393 the old single-row layout left only ~84px (6-7 Thai chars) for
// the name beside the right cluster → guaranteed cut. So: row1 = the tools only (QI chip, badge, bell,
// avatar), right-aligned; row2 = "สวัสดีคุณ<name>" at FULL width, as Figma writes it, the name stepping down
// in size when long and moving whole to the next line rather than breaking (features/v2-home/greeting-name.ts);
// row3 = the element line (unchanged). Row1 used to carry a small "สวัสดีคุณ" label too, and on a phone the
// tools squeezed it to "สวัสดี…" (owner, 2026-11-30).
function Greeting({ name, mascotCharacter, element, profile, membership, upgradeOffer, loading, qi, freeQi }: { name: string; mascotCharacter: string; element: ElementInfo; profile: Profile; membership?: MembershipLike | null; upgradeOffer?: UpgradeOfferView | null; loading: HomeScreenLoading; qi?: number | null; freeQi?: number | null }) {
  return (
    // Home composes the shared right cluster DIRECTLY (<HeaderTools/>) instead of <AppHeader/>'s row.
    // Reason, found by looking at the render rather than the diff: AppHeader lays title and tools side by
    // side, so dropping Structure A into its `left` slot narrowed the whole column and the element line
    // started wrapping onto two lines. Structure A exists precisely so the NAME owns the full width
    // (ฟีม 2026-07-26 — a real name must never truncate); a shared header that quietly costs 96px of that
    // width defeats it. The genuinely shared thing is the CLUSTER, which is what this uses.
    //
    // The pill also changes skin here: it was lime + navy + rounded-full, Figma (636:12792) is grade-yellow +
    // cyan + r8 with a cyan glow. Correct pixels, and the UI still never computes the payment rule — but as
    // of #384 the input is `membership` (composed by the PAGE from the user row) rather than the boolean
    // `profile.showUpgrade`, because that boolean could not say "ไม่รู้" and so said "ยังไม่จ่าย" on error.
    // Figma header row (333:6545): px-24 py-16 → px-2 on top of the column's px-4.
    // Slice 25 (owner, design D, 2026-12-07): below 400 px the header gives room to the fortune card — tighter
    // padding, no "สวัสดีคุณ", "คุณธาตุ…" and ดูดวงของฉัน at the end of the element line. 400 px and up is unchanged.
    <header data-testid="home-header" className="flex flex-col gap-1.5 px-2 py-4 font-ibm max-[399px]:pb-2.5 max-[399px]:pt-1.5">
      <div className="flex min-h-8 items-center justify-end gap-2">
        <QiChip qi={qi} freeQi={freeQi} />
        {loading.profile ? <HeaderToolsSkeleton /> : (
          <HeaderTools
            membership={membership}
            upgradeOffer={upgradeOffer}
            avatarName={name}
            avatarPictureUrl={profile.pictureUrl}
          />
        )}
      </div>
      {/* "สวัสดีคุณ" + the name at FULL width. The name is an inline-block, so when it does not fit after
          "สวัสดีคุณ" it moves whole to the next line; break-words handles long unbroken text so it can never
          overflow, and line-clamp-3 caps the height (the greeting line + at most two lines of name).
          An EMPTY name renders a grey bar, not an empty h1: the pre-mount frame (<HomeSkeleton/>) cannot
          read the cookie, and a zero-height heading there would collapse the header and move everything
          below it on the very next frame — the layout jump this whole card exists to remove.
          Slice 34: the อัพเกรด pill hangs from the avatar into the end of this line, so a long name stops short of it. */}
      {name
        ? <Link href="/v2/account" className={`block w-fit max-w-full ${upgradeOffer ? 'pr-14' : ''}`}><h1 data-testid="greeting-name" className={`line-clamp-3 break-words font-bold text-v3-navy ${greetingNameClass(name)}`}><span data-testid="greeting-hello" className="max-[399px]:hidden">สวัสดีคุณ</span><span data-testid="greeting-name-text" className="inline-block max-w-full">{name}</span></h1></Link>
        : <Skeleton className="my-1 h-6 w-40 rounded" />}
      {/* the element line and ดูดวงของฉัน: stacked from 400 px, one row below it (slice 25) */}
      <div data-testid="home-element-row" className="flex flex-col gap-1.5 max-[399px]:flex-row max-[399px]:items-center max-[399px]:justify-between max-[399px]:gap-2">
        <ElementLine mascotCharacter={mascotCharacter} element={element} loading={loading.mascot} />
        {/* #359 (ซินแสนุ้ย 2026-09-15): ปุ่ม "ดูดวงของฉัน" หลังบรรทัดดิถี — ให้รู้ว่ากดเข้าดวงตัวเองได้ */}
        <Link
          href="/v2/destiny"
          data-testid="home-my-destiny"
          className="mt-1 inline-flex w-fit shrink-0 items-center gap-1 rounded-full bg-v3-sapphire/10 px-3 py-1 text-[13px] font-bold text-v3-sapphire max-[399px]:mt-0"
        >
          ดูดวงของฉัน
          <span aria-hidden>›</span>
        </Link>
      </div>
    </header>
  )
}

// The right cluster while the user row is still in flight (loading.profile).
//
// 🔴 THE SAME TRAP AS THE MASCOT, ON A SECOND SURFACE — and the card only named the first one.
// <TopBarAvatar/> falls through to `01-nav.png` (the mascot) whenever there is no picture_url, so the
// un-skeletoned header does exactly what DoD 3 forbids: it shows a plausible stand-in and then swaps to
// the real photo. Greying the avatar closes it in the same move as the mascot, from the same flag.
//
// The BELL stays real: it is a static control, not user data, and it is the one thing in this row that is
// already true at frame 1. Skeletoning it would grey out something we know.
//
// The upgrade pill reserves its 84×32 as a grey block. That is a deliberate trade: a PAID member's row
// then loses the pill when the row lands (the label to its left widens; nothing moves vertically), which
// costs one horizontal reflow. The alternative — render nothing and let the pill appear for the majority
// who are unpaid — pays that same reflow for MORE people, and leaves a hole where DoD 3 asks for a block.
function HeaderToolsSkeleton() {
  return (
    <div data-testid="header-tools-skeleton" className="flex shrink-0 items-center gap-2">
      <Skeleton className="h-8 w-[84px] rounded-lg" />
      <TopBarBell variant="solid" href="/v2/notifications" />
      <Skeleton className="size-10 rounded-full" />
    </div>
  )
}

// notification panel — bottom sheet with a REAL empty state. PARKED, not deleted (Rule 1 · ฟีม 2026-07-29:
// "เอาหน้าเต็ม แล้วเอา modal เก็บไว้ก่อน เพราะหน้าเต็มคือหน้าที่ design มา"). The home bell now links to the
// full /v2/calendar/notifications page instead of opening this; kept here so re-instating the modal is a
// one-line re-wire, never a rebuild. (tsc does not enforce noUnusedLocals, so a parked local is clean.)
function NotificationPanel({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30" onClick={onClose}>
      <div className="w-full max-w-md rounded-t-[28px] bg-white p-6 pb-10 font-ibm" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="การแจ้งเตือน">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-bold leading-7 text-v3-navy">การแจ้งเตือน</h2>
          <button type="button" aria-label="ปิด" onClick={onClose} className="grid size-8 place-items-center rounded-full text-v3-text-muted hover:bg-v3-ghost-white">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <div className="grid place-items-center gap-3 py-10 text-center">
          <div className="grid size-14 place-items-center rounded-full bg-v3-ghost-white text-3xl">🔔</div>
          <p data-testid="notif-empty" className="text-sm font-medium leading-5 text-v3-text-muted">ยังไม่มีการแจ้งเตือน</p>
        </div>
      </div>
    </div>
  )
}

// element sub-line under the greeting. element comes from the same settled COMPUTE as the mascot
// (resolved before this screen mounts) → never "loading" here; too caught the old skeleton branch as
// dead in prod, so it's gone. Two states:
//   has data → "ธาตุของคุณคือ {ธาตุ} · {ดิถี}" (drop the "· ดิถี" if strengthLabel is null/blank — partial)
//   no data  → render NOTHING (hide the whole row — no orphan mascot beside empty text)
// The ดิถี band (persona/bazi) enhances IN later (or never, graceful) — element must NOT wait on bazi
// liveness (decision A w/ goo 2026-07-25). Copy-agnostic: renders whatever string goo emits (ground-truth ดิถี).
function ElementLine({ mascotCharacter, element, loading }: { mascotCharacter: string; element: ElementInfo; loading: boolean }) {
  // Loading is checked BEFORE the null-element branch on purpose. Both states have no element to show, but
  // they are different sentences: "ยังไม่มา" (a grey block, the row holds its place) vs "ไม่มี" (the row is
  // hidden entirely, the old behaviour). Collapsing them would make the row appear out of nowhere the
  // moment the chart lands — the same reveal-by-surprise the grey block exists to prevent.
  if (loading) {
    return (
      <div data-testid="element-line-skeleton" className="flex items-start gap-1">
        <Skeleton className="h-8 w-[26px] shrink-0 rounded" />
        <Skeleton className="mt-1 h-4 w-48 max-w-full rounded" />
      </div>
    )
  }
  if (!element.elementTh) return null
  return (
    // items-start: mascot stays top-aligned with line 1 when the text wraps to 2 lines on narrow screens.
    <div className="flex min-w-0 items-start gap-1">
      {/* Figma Mascot 26×32, gap 4 */}
      <span className="relative h-8 w-[26px] shrink-0">
        {/* missing-file safety (goo caught: characters/ empty → path 404s): fall back to static hero */}
        <MascotImg src={mascotCharacter} />
      </span>
      {/* The ดิถี band is GROUND-TRUTH bazi vocab (ดิถีแข็งเกินไป ฯลฯ) — must NEVER be clipped to fit (บอง).
          So WRAP, don't truncate: 1 line at ≥393, wraps to 2 at 360/320. min-w-0 lets it wrap in the flex row. */}
      {/* Slice 25: the size follows the width (14 px at 350, 16 px from 400), and below 400 px the prefix shortens
          to "คุณธาตุ". Only the prefix: the ดิถี band after it is never shortened. */}
      <p data-testid="element-line" className="min-w-0 text-[length:clamp(14px,4vw,16px)] font-bold leading-6 text-v3-text-body">
        <span className="max-[399px]:hidden">ธาตุของคุณคือ </span><span className="hidden max-[399px]:inline">คุณธาตุ</span>{element.elementTh}
        {/* trim-guard: a whitespace-only band (" ") is truthy but paints an orphan " · " — drop it.
            goo closes this at the data layer (too's whitespace bare-bullet catch); this is the visual belt. */}
        {element.strengthLabel?.trim() ? ` · ${element.strengthLabel.trim()}` : ''}
      </p>
    </div>
  )
}

// ── Fortune card (daily-session) ────────────────────────────────────────────────────────────────
// Home v3 slice 2: home renders its own <HomeFortuneCard/> (Figma 55755:948) and no longer uses the shared
// <DailyFortuneCard/>, which stays as it is for ปฏิทินดวง. The grade box takes the grade-scale colours.
// LOADING = a centred spinner (ผู้ใช้ 2026-09-12: "เป็นหมุน ๆ" เหมือน /account) inside the card's own frame,
// with a min-height so the manifest CTA + ดวงสมพงศ์ cards below don't jump when the fortune arrives. The old
// row-for-row grey skeleton (FortuneSkeleton) was replaced — one loading language across home + /account.
function ScoreRingCard({ fortune, loading, person, opensToday, friendsOpened }: { fortune: DailyFortune | null; loading: boolean; person: FeCalcInput | null; opensToday?: number | null; friendsOpened?: FriendsOpenedToday | null }) {
  // Home v3 slice 2: the loading/empty frame wears the designed card's sapphire ground and r26, so the
  // reveal changes the content, not the colour of the biggest block on the screen.
  if (loading || !fortune) {
    // ผู้ใช้ 2026-09-12: อยากให้ตอนโหลด "เป็นหมุน ๆ" เหมือน /account แทน skeleton บล็อกเทา.
    const empty = !loading && !fortune
    return (
      <section
        data-testid="zone1-skeleton"
        aria-busy={!empty}
        className="mb-2 grid min-h-[360px] place-items-center gap-2 rounded-[26px] bg-v3-sapphire p-6 text-center"
      >
        {empty ? (
          <p className="text-sm font-medium text-white/80">ยังไม่มีข้อมูลดวงวันนี้</p>
        ) : (
          <>
            <Spinner className="size-8 text-v3-lime" />
            <span className="text-[12px] text-white/80">กำลังดูดวงวันนี้…</span>
          </>
        )}
      </section>
    )
  }
  return <LoadedFortune fortune={fortune} person={person} opensToday={opensToday} friendsOpened={friendsOpened} />
}

// Split out so the day-colour and strip reads start only once the fortune (and its date) is known.
//
// Slice 5 — the seven-day strip. `selected` moves the instant a day is tapped (the box slides); `shown` is
// the day the body draws, and it follows `selected` only once that day's card is in, so the old body stays
// put (dimmed) while the new one loads and the frame never changes height mid-load. Today is always
// home-fortune's own answer; another day is the calendar's day route (useDayFortune).
/** FOMO 03 for the card: up to three friends' faces and the line's parts; null = no friend opened, 02 stays. */
function friendsOpenedCard(v: FriendsOpenedToday | null | undefined) {
  const parts = friendsOpenedParts(v, FRIENDS_OPENED_STYLE)
  return parts && v ? { faces: v.friends.slice(0, 3), ...parts } : null
}

export function LoadedFortune({ fortune, person, opensToday, friendsOpened }: { fortune: DailyFortune; person: FeCalcInput | null; opensToday?: number | null; friendsOpened?: FriendsOpenedToday | null }) {
  // Slice 25 (owner, design D, 2026-12-07): home shows today only, so the blue card fits the first screen; other
  // days are one tap away in the calendar. Slice 5's strip (WeekStrip in HomeFortuneCard, useWeekStrip) is left in
  // the code, unused, so it can come back without a rebuild. `person` stays in the props for that reason.
  void person
  const today = /^\d{4}-\d{2}-\d{2}/.test(fortune.date) ? fortune.date.slice(0, 10) : ''
  const body: DayCard = {
    grade: fortune.grade,
    percent: fortune.percent,
    verdict: fortune.verdict,
    // strip a trailing "(เหมาะ NN%)" — the percent already lives in the grade box
    headline: fortune.headline.replace(/\s*\(เหมาะ\s*\d+\s*%\)\s*$/, '').trim(),
    suitable: fortune.best.text,
    avoid: fortune.worst.text,
  }
  const dayColors = useDayColors(today)
  // แชร์ให้เพื่อน (slice 6): the day on screen, through the app's share system. The +N QI share line is claimed
  // once per page load (the engine caps it daily, shared with every other share), then the link is shared —
  // the same order the card-reading screen uses — and the note says what the engine actually credited.
  const [shareBusy, setShareBusy] = useState(false)
  const [note, setNote] = useState('')
  const earned = useRef<{ awarded?: boolean; capped?: boolean; earnedQi?: number } | null>(null)
  const onShare = async () => {
    if (shareBusy) return
    setShareBusy(true)
    setNote('')
    try {
      if (!earned.current) {
        try {
          const r = await fetch('/api/qi-earn', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'share' }) })
          const j = (r.ok ? await r.json().catch(() => null) : null) as { awarded?: boolean; capped?: boolean; earnedQi?: number } | null
          if (j && (j.awarded || j.capped)) earned.current = j
        } catch { /* QI unreachable: share anyway, try the line again next tap */ }
      }
      const s = dayShare({
        date: today, today, grade: body.grade, percent: body.percent, headline: body.headline, suitable: body.suitable,
        colors: (dayColors ?? []).map((c) => c.name), gradeColor: gradeFill(body.grade, body.verdict).fill,
      })
      const result = await shareAsInvite({ title: s.title, text: s.text, og: s.og })
      setNote(shareNote(earned.current, result))
      // the first credit is reported once; later taps today read as already credited
      if (earned.current?.awarded) earned.current = { capped: true }
    } finally {
      setShareBusy(false)
    }
  }
  return (
    <div className="mb-2" data-testid="home-fortune">
      <HomeFortuneCard
        {...body}
        // API "2026-06-01" → "1 มิถุนายน 2569" (พ.ศ.). Never leak a raw ISO: malformed ISO → hide; non-ISO → pass.
        dateLine={formatThaiLongDate(fortune.date) || (/^\d{4}-\d{2}-\d{2}/.test(fortune.date) ? '' : fortune.date)}
        dayWord="วันนี้"
        date={today}
        dayColors={dayColors}
        chartColors={chartChips(fortune.chartElements)}
        onShare={() => void onShare()}
        shareBusy={shareBusy}
        shareNote={note}
        opensLine={opensTodayLine(opensToday)}
        friendsOpened={friendsOpenedCard(friendsOpened)}
      />
    </div>
  )
}

// ── Manifest / mascot card (Zone 2) ──────────────────────────────────────────────────────────────
// The card's gradient comes from the USER'S element (ดวง → มาสคอต → ธาตุ → สีพื้น, ฟีม's idea). ไม้ (wood)
// is EXACT from Figma; the other four are Lamun's PROPOSAL — kept in ONE map so ฟีม can swap without a
// rebuild. ⚠️ ไฟ/ดิน/ทอง/น้ำ AWAIT ฟีม's decision (see PR) — not final.
const ELEMENT_GRADIENTS: Record<string, { from: string; to: string }> = {
  'ไม้': { from: '#91d8d2', to: '#e0ffc4' }, // wood — Figma exact (LOCKED)
  'ไฟ': { from: '#f6a99f', to: '#ffe6c8' }, // fire — proposal (warm coral → peach)
  'ดิน': { from: '#e8cd94', to: '#fbf1d2' }, // earth — proposal (golden sand → cream)
  'ทอง': { from: '#cfd7e1', to: '#f3f6fb' }, // metal — proposal (soft silver → near-white)
  'น้ำ': { from: '#9cc5f1', to: '#d9edff' }, // water — proposal (sky → pale blue)
}
const WOOD_GRADIENT = ELEMENT_GRADIENTS['ไม้'] // default when elementTh is null/unknown — card is never colourless
// While the chart is still in flight the card must not wear an ELEMENT colour. WOOD is the settled-but-
// unknown default; using it during loading would paint a specific person's element (green) and then
// re-paint it (e.g. fire) the instant the chart lands — a whole-card colour flip, which is DoD 3's
// fallback-then-swap at the largest scale on the screen. Neutral grey cannot be mistaken for an element,
// so the single reveal stays single.
const LOADING_GRADIENT = { from: '#EDEEEF', to: '#F7F8F8' }

function ManifestCard({ mascotCharacter, element, loading }: { mascotCharacter: string; element: ElementInfo; loading: boolean }) {
  const g = loading ? LOADING_GRADIENT : (element.elementTh && ELEMENT_GRADIENTS[element.elementTh]) || WOOD_GRADIENT
  return (
    // overflow-hidden clips the overflowing mascot (intended). The mascot scales with the card (w-[48%]) so
    // the left lane stays proportional at 393/360/320 (a fixed 187px mascot cramped the title to 4 lines @320).
    <section className="relative h-full overflow-hidden rounded-[24px] py-6 pl-6 pr-5" style={{ background: `linear-gradient(to right, ${g.from}, ${g.to})` }}>
      {/* content — z ABOVE the mascot/coin so the button is always readable + clickable (ฟีม, all 60 mascots) */}
      <div className="relative z-10 flex flex-col items-start gap-3">
        {/* title wraps in the LEFT lane (max-w keeps it off the mascot) */}
        <p className="max-w-[54%] text-base font-bold leading-6 text-[#1f2937]">มานิเฟส สิ่งที่คุณปรารถนา แล้วปล่อยให้จักรวาลนำทาง</p>
        {/* button: single line, extends under the mascot (Figma ~198px > column) — on top (z-10) so it stays
            readable. spelling: ปรารถนา (Figma's ปราถนา is a typo).
            A1: now goes to the shared เร็วๆ นี้ page as มานิเฟส — the service exists in the catalog, the
            feature does not, so the honest destination is the one that says so by name. */}
        <Link href={hrefById('manifest')} className="inline-block whitespace-nowrap rounded-full bg-v3-sapphire px-6 py-2 text-center text-sm font-semibold uppercase leading-5 text-v3-lime">เพิ่มความปรารถนาของคุณ</Link>
      </div>
      {/* mascot from the chart — right-anchored + rotated + overflowing (clipped). pointer-events-none so a
          tap passes through to the button. onError → hero fallback (like MascotImg).
          Loading → the SAME box as a grey block, so the mascot arrives once, in place, at final size. */}
      {loading
        ? <div aria-hidden data-testid="manifest-mascot-skeleton" className="pointer-events-none absolute right-[-5.8%] top-[-22px] z-[1] aspect-[187/217] w-[52%] rotate-[7deg] animate-pulse rounded-2xl bg-black/5" />
        : <ManifestMascot src={mascotCharacter} />}
      {/* coin — decorative, bottom-right, gentle 2s float. pointer-events-none. reduced-motion → still. */}
      {/* Figma illustration 65×65 at (306,97) on the 361-wide card → right −10px, ~6px above the bottom edge */}
      <Image src="/images/v2/zone2/coin.png" alt="" width={65} height={65} aria-hidden className="zone2-coin pointer-events-none absolute bottom-[6px] right-[-10px] z-[5] size-[65px]" />
      <style dangerouslySetInnerHTML={{ __html: `@keyframes zone2-coin{0%{transform:rotate(0) scale(1) translateY(0)}25%{transform:rotate(-3deg) scale(1.03) translateY(-3px)}50%{transform:rotate(0) scale(1.05) translateY(-6px)}75%{transform:rotate(3deg) scale(1.03) translateY(-3px)}100%{transform:rotate(0) scale(1) translateY(0)}}.zone2-coin{animation:zone2-coin 2s cubic-bezier(.45,0,.55,1) infinite;transform-origin:center}@media(prefers-reduced-motion:reduce){.zone2-coin{animation:none}}` }} />
    </section>
  )
}

// mascot inside the manifest card — same missing-file safety as MascotImg (404 → hero fallback).
function ManifestMascot({ src }: { src: string }) {
  const [current, setCurrent] = useState(src)
  return (
    <div aria-hidden data-testid="manifest-mascot" className="pointer-events-none absolute right-[-5.8%] top-[-22px] z-[1] aspect-[187/217] w-[52%] rotate-[7deg]">
      <Image src={current} alt="" fill sizes="187px" style={{ objectFit: 'contain' }} onError={() => setCurrent(HERO_FALLBACK)} />
    </div>
  )
}

// ── Zone 3: ดวงสมพงศ์ (mindful-moments-section, Figma 55755:1040 in Home — UX v3 55755:915) ──────────────
// The section's sky background, a straight top edge and two white mounds at the bottom · 2 cards (love = pink,
// colleague = purple) with Figma's circles, mascots and 2 s motion — placement and motion live in
// features/v2-home/somphong-figma.ts. The mascots are FIXED per Figma, not the member's chart.
const charSrc = (n: string) => `/images/v2/characters/${n}.webp`

function SomphongSection({ ranWithMe }: { ranWithMe: RanWithMeView[] | null }) {
  const friend = ranWithMe?.[0] ?? null
  const parts = ranWithMeParts(friend)
  // ส่วนสุดท้ายของหน้าแรกแล้ว (2026-11-09) → เผื่อล่างให้พ้นแถบเมนูลอย ไม่งั้นปุ่ม "ดูฟีเจอร์ทั้งหมด" โดนทับ
  return (
    <section className="relative -mx-4 overflow-hidden px-4 pt-14 pb-[calc(8.5rem+env(safe-area-inset-bottom))]">
      <Image src="/images/v2/zone3/somphong-bg.jpg" alt="" fill priority sizes="100vw" aria-hidden className="pointer-events-none -z-10 object-cover" />
      {/* Figma 55755:1062 / 55755:1063: two 451×28 mounds at the bottom only (a cream one flipped, then a white one
          over it); the top edge is straight. */}
      <SomphongMound fill="#F9F4F0" flipped className="-bottom-4" />
      <SomphongMound fill="#FFFFFF" className="-bottom-[13px]" />
      <h2 className="text-xl font-bold leading-7 text-[#0B305B]">ดวงสมพงศ์</h2>
      {/* slice 11 · FOMO 04 (Figma 55755:9757) — the row TAKES THE PLACE of the section description, directly under
          the title; with nobody waiting the description comes back (the FOMO page's note 04). The newest
          invite-code friend who ran ดูดวงคู่รัก on this member and is still waiting for a run back; the tap opens
          the love screen with them filled in. */}
      {friend && parts ? (
        <FriendFomoRow testId="home-ran-with-me" variant="home" href={lookBackHref(friend.pairId)} faces={[friend]}>
          <span className="block">
            {parts.lead}
            {parts.score ? <> <span className="whitespace-nowrap text-[#1455A4]">{parts.score}</span></> : null}
          </span>
          <span className="block">{parts.tail}</span>
        </FriendFomoRow>
      ) : (
        /* 2 FIXED lines per Figma (was one long flowing string) */
        <p className="text-sm font-medium leading-5 text-[#464646]">
          เช็คความเข้ากันของคุณกับคนพิเศษ ดูดวงคู่ครอง
          <br />
          ทั้งความรัก การเงิน สุขภาพ เพื่อเสริมดวงคู่ให้แข็งแกร่ง
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <SomphongCard title="ดูดวงคู่รัก" bg="#FBD9E7" radial="pink" href="/v2/service/compatibility/love">
          <LoveMascots />
        </SomphongCard>
        <SomphongCard title="ดูดวงเพื่อนร่วมงาน" bg="#ECD9FB" radial="purple" href="/v2/service/compatibility/colleague">
          <ColleagueMascots />
        </SomphongCard>
      </div>
      {/* Figma: 8px from the card row to the tertiary CTA */}
      <Link href="/v2/service" className="mx-auto mt-2 block w-fit rounded-full border border-v3-sapphire px-6 py-2 text-center text-sm font-semibold uppercase leading-5 text-v3-sapphire">ดูฟีเจอร์ทั้งหมด</Link>
      <SomphongKeyframes />
    </section>
  )
}

// Figma's mound: a 451×28 ellipse, 29px past the left edge (Figma 55755:1062 / 55755:1063).
function SomphongMound({ fill, flipped, className }: { fill: string; flipped?: boolean; className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 451 28" preserveAspectRatio="none" className={`pointer-events-none absolute -left-[29px] z-0 h-7 w-[451px] max-w-none ${flipped ? '-scale-y-100' : ''} ${className}`}>
      <ellipse cx="225.5" cy="13.5" rx="225.5" ry="13.5" fill={fill} />
    </svg>
  )
}

// A2/A3: the whole card is the tap target (it always looked like one). `href` is a prop, not a constant,
// because the two cards differ ONLY by it — a card that knew its own destination would make the pair
// indistinguishable in the place where they actually differ.
// Figma 55755:1046 / 55755:1055: one set of circles per card, 262px, at (−43, −9) pink and (−42.5, −7) purple.
function SomphongCard({ title, bg, radial, href, children }: { title: string; bg: string; radial: 'pink' | 'purple'; href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="relative block h-[150px] flex-1 overflow-hidden rounded-2xl px-4 py-6" style={{ backgroundColor: bg }}>
      <img src={`/images/v2/zone3/radial-group-${radial}.svg`} alt="" aria-hidden className={`pointer-events-none absolute z-0 size-[262px] max-w-none ${radial === 'pink' ? '-left-[43px] -top-[9px]' : '-left-[42.5px] -top-[7px]'}`} />
      <h3 className="relative z-10 text-base font-bold uppercase leading-6 text-[#0B305B]">{title}</h3>
      {children}
    </Link>
  )
}

const px = (n: number) => `${n}px`
const box = (r: { left: number; top: number; width: number; height: number }): React.CSSProperties => ({ left: px(r.left), top: px(r.top), width: px(r.width), height: px(r.height) })
// a group centred on the card with Figma's offset (left: calc(50% ± n px), translateX(−50%))
const groupStyle = (g: { width: number; height: number; centerOffset: number; top: number }): React.CSSProperties => ({
  left: `calc(50% + ${g.centerOffset}px)`, top: px(g.top), width: px(g.width), height: px(g.height),
})

/** Figma 55755:1054: the heart, then 01_ชวด-ไม้ (right, clipped to a rounded box), then 01_ชวด-ไฟ (left, mirrored). */
function LoveMascots() {
  return (
    <div aria-hidden className="pointer-events-none absolute z-[5] -translate-x-1/2" style={groupStyle(LOVE_GROUP)}>
      <img src="/images/v2/zone3/icon-somphong-vector.svg" alt="" className="z3-heart absolute" style={{ ...box({ left: LOVE_HEART.left, top: LOVE_HEART.top, width: LOVE_HEART.size, height: LOVE_HEART.size }) }} />
      <div className="z3-wood-x absolute" style={box(LOVE_WOOD.wrapper)}>
        <div className="z3-wood absolute inset-0 flex items-center justify-center">
          <div className="relative shrink-0 overflow-hidden" style={{ width: px(LOVE_WOOD.inner.width), height: px(LOVE_WOOD.inner.height), borderRadius: px(LOVE_WOOD.inner.radius), transform: LOVE_WOOD.inner.matrix }}>
            <img src={charSrc('01_ชวด-ไม้')} alt="" className="absolute max-w-none" style={box(LOVE_WOOD.img)} />
          </div>
        </div>
      </div>
      <div className="z3-fire-x absolute" style={box(LOVE_FIRE.wrapper)}>
        <div className="z3-fire absolute inset-0 flex items-center justify-center">
          <div className="relative shrink-0" style={{ width: px(LOVE_FIRE.inner.width), height: px(LOVE_FIRE.inner.height), transform: LOVE_FIRE.inner.matrix }}>
            <img src="/images/v2/zone3/rat-fire-flame.webp" alt="" className="absolute max-w-none" style={box(LOVE_FIRE.img)} />
          </div>
        </div>
      </div>
    </div>
  )
}

/** Figma 55755:1060: seven mascots at Figma's boxes, painted in Figma's order. */
function ColleagueMascots() {
  return (
    <div aria-hidden className="pointer-events-none absolute z-[5] -translate-x-1/2" style={groupStyle(COLLEAGUE_GROUP)}>
      {COLLEAGUE.map((m, i) => (
        <div key={m.name} className={`z3-col-${i} absolute`} style={box(m)}>
          <img src={charSrc(m.name)} alt="" className="absolute max-w-none" style={box(m.img)} />
        </div>
      ))}
    </div>
  )
}

function SomphongKeyframes() {
  return <style dangerouslySetInnerHTML={{ __html: SOMPHONG_MOTION_CSS }} />
}
const SOMPHONG_MOTION_CSS = somphongMotionCss()

// ── Zone 4 — โหมดเซียน (mindful-moments-section · Figma 333:6885) ──────────────────────────────────
// The blue habit-card is the shared <HabitCard/> (with the 3-piece cohort motion); this section adds the
// header, the 3 property cards, and the tertiary CTA around it.
// `lines` is DISPLAY copy, broken to fit a narrow card — it is not the service name and must never be
// joined back into one ("เสี่ยงไพ่ออราเคิลเคี้ยงคุง" has no space where the line break is). `serviceId`
// is what travels; the title comes from the catalog. See comingSoonHrefById.
// ไอคอนภาพจริงต่อบริการ (public/images/v2/home/sian/*.png): oracle=ไพ่, spirit=ดาว, sian=เซียมซี
const SIAN_CARDS: { icon: string; lines: string[]; serviceId: ServiceId }[] = [
  { icon: 'oracle', lines: ['เสี่ยงไพ่', 'ออราเคิล', 'เคี้ยงคุง'], serviceId: 'oracle-kiang' },
  { icon: 'spirit', lines: ['เสี่ยงไพ่', 'จิตวิญญาณ', 'แดนสวรรค์'], serviceId: 'spirit-heaven' },
  { icon: 'sian', lines: ['เซียมซีโป๊ยเซียน', '(NEW)'], serviceId: 'sian' },
]

// ซ่อนไว้ก่อน (gafiw 2026-11-09) — เปิดคืนโดยใส่ <Reveal><SianSection /></Reveal> ใต้ดวงสมพงศ์
function SianSection() {
  return (
    // Figma 333:6885: bg WHITE, full-bleed, px-16 py-32, gap 8 — flush against ดวงสมพงศ์ above and ซินแส below.
    <section className="-mx-4 flex w-[calc(100%+2rem)] flex-col items-center gap-2 bg-white px-4 py-8">
      {/* section-header (left) */}
      <div className="flex w-full flex-col gap-2 pb-2">
        <h2 className="text-xl font-bold leading-7 text-v3-navy">โหมดเซียน</h2>
        <p className="text-sm font-medium leading-5 text-v3-text-body">
          ปลดล็อกพลังทำนายขั้นสูง วิเคราะห์ดวงชะตาแบบเจาะลึก
          <br />
          รู้ก่อน เตรียมพร้อมก่อน ด้วยระบบ AI ระดับเซียน
        </p>
      </div>
      {/* habit-card (big blue) — shared component, now with the 3-piece cohort motion (Zone 4 + Zone 6) */}
      <HabitCard
        // 112x120.8 keeps roughly the visual weight of the 97.94x142.46 rectangle it replaces (same area at
        // the artwork's own 536:578 ratio) — a near-square book at the old WIDTH would have read as smaller.
        // Enlarged (ฟีม, "ขยาย icon ทั้ง 4") together with the 3 mini-card icons: w 112→132 AND the cap lifted
        // to 46% (the 38% default was already clipping it ~106px), so the cover actually grows on the card.
        art={{ src: '/images/v2/home/%E0%B8%A0%E0%B8%B2%E0%B8%9E%E0%B8%AB%E0%B8%99%E0%B8%B1%E0%B8%87%E0%B8%AA%E0%B8%B7%E0%B8%AD.png', w: 132, h: 142.4 }}
        artMaxWidth="46%"
        // the card's mascots stay: the 水 printed on the cover is visibly smaller than the card's own, so the
        // two read as foreground and background (ฟีม's call after seeing the real route).
        smallMascotAt={{ xPct: 56, yPct: -14 }}
        title="หนังสือเล่มเดียวในโลก"
        desc={
          <>
            วิเคราะห์ดวงชะตาเชิงลึก
            <br />
            รวบรวมเป็นหนังสือส่วนตัว
          </>
        }
        cta={{ variant: 'primary', label: 'ซื้อเลย', href: hrefById('one-book') }}
        bgImage="/images/v2/home/bg/book.png"
      />
      {/* 3 property cards — ภาพพื้นหลังต่อบริการ (จาก Drive) + scrim ขาวจางให้ตัวหนังสืออ่านออก */}
      <div className="flex w-full gap-2">
        {SIAN_CARDS.map((c) => (
          <Link
            key={c.icon}
            href={hrefById(c.serviceId)}
            className="relative flex flex-1 self-stretch overflow-hidden rounded-2xl p-4"
            style={{ backgroundImage: `url(/images/v2/home/bg/${c.icon}.png)`, backgroundSize: 'cover', backgroundPosition: 'center' }}
          >
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-white/45" />
            {/* Figma "Property Type": p-16, gap 10, items-center, 67px icon, 14/20 SemiBold navy CENTRED uppercase */}
            <div className="relative z-[1] flex flex-1 flex-col items-center justify-start gap-2.5">
              <img src={`/images/v2/home/sian/${c.icon}.png`} alt="" aria-hidden className="size-[67px] object-contain" />
              <p className="w-full text-center text-sm font-semibold uppercase leading-5 text-v3-navy">
                {c.lines.map((l) => (
                  <span key={l} className="block leading-5">{l}</span>
                ))}
              </p>
            </div>
          </Link>
        ))}
      </div>
      <Link href="/v2/service" className="mx-auto block w-fit rounded-full border border-v3-sapphire px-6 py-2 text-center text-sm font-semibold uppercase leading-5 text-v3-sapphire">
        ดูฟีเจอร์ทั้งหมด
      </Link>
    </section>
  )
}

// (ServiceSection + SinseCard removed 2026-07-28 — Zones 4/5/6 now render real sections SianSection ·
//  SinseSection · PajeuSection; the two empty-placeholder frames were dead. Git history preserves them.)

// ── White-mound wave divider (rebuilt as SVG — Figma "White Mound") ──────────────────────────────
function WhiteMoundDivider() {
  return (
    <div aria-hidden className="my-2 -mx-4 h-7 w-[calc(100%+2rem)] text-v3-lemon-chiffon">
      <svg viewBox="0 0 451 27" preserveAspectRatio="none" className="h-full w-full" fill="currentColor">
        <path d="M0 27 V10 Q112 -6 225 8 T451 10 V27 Z" />
      </svg>
    </div>
  )
}

// (Bottom nav extracted 2026-07-28 → features/v2-home/components/CalendarMenu.tsx — a shared multi-state menu
//  used by home + the calendar flow. Home renders <CalendarMenu state="default" />. Git history preserves the
//  inline HomeBottomNav.)

// ── Logout confirm modal (provisional per frozen) ────────────────────────────────────────────────
export default V2HomeScreen
