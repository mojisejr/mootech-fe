// MuMate v2 entry (Slice 1). TWO gates stack here:
//   1. TEAM preview gate (v2_access) — SSR (getServerSideProps): no cookie → render the passkey
//      form; the whole /v2 surface is team-only.
//   2. APP identity — CLIENT via useV2AuthGate (mount-safe, cookie-truth, login-loop invariant):
//      anon → onboarding carousel, loading/pre-mount → wait (splash), authed → home.
import type { GetServerSideProps } from 'next'
import { isPaidMember } from '@/lib/v2/tier'
import { useRouter } from 'next/router'
import { useEffect, useState } from 'react'
import { isV2Authenticated } from '@/lib/v2/gate'
import { useV2AuthGate } from '@/features/auth/hooks/useV2AuthGate'
import type { AuthStatus } from '@/lib/auth/resolve-auth'
import { useV2Home } from '@/features/auth/hooks/useV2Home'
import { useV2Logout } from '@/features/auth/hooks/useV2Logout'
import { useHomeFortune } from '@/features/home/hooks/useHomeFortune'
import { useMascot } from '@/lib/personalization/use-mascot'
import { animalFromCompute } from '@/lib/personalization/mascot'
import { resolveGreetingElementTh } from '@/lib/personalization/compute-source'
import { AuthLoadingGate } from '@/features/v2-shell/components/AuthLoadingGate'
import ScreenIdentityStuck from '@/components/screen-identity-stuck'
import { HomeSkeleton } from '@/features/v2-home/components/HomeSkeleton'
import { V2GateForm } from '@/features/v2-shell/components/V2GateForm'
import { OnboardingCarousel } from '@/features/onboarding/components/OnboardingCarousel'
import { endNewcomerGuide } from '@/features/v2-guide/NewcomerCoach'
import { COURSE_REDEEM_KEY } from '@/features/course/redeem'
import { clearReturnCookie, hasReturnMarker, takeReturnPath, TAISUI_RETURN_COOKIE } from '@/features/v2-taisui/return'
import { NEWYEAR_PATH, takeNewYearReturn } from '@/lib/newyear/return'
import { ReturnLoading } from '@/features/v2-taisui/components/ReturnLoading'
import { isBirthProfileComplete } from '@/lib/bazi-bridge/input'
import { V2HomeScreen } from '@/features/v2-home/components/V2HomeScreen'
import { useHomeQi } from '@/features/v2-home/hooks/useHomeQi'
import { useUpgradeOffer } from '@/features/v2-home/hooks/useUpgradeOffer'
import { useHomeFreeUse } from '@/features/v2-home/hooks/useHomeFreeUse'
import { useHomeElementGoal } from '@/features/v2-home/hooks/useHomeElementGoal'
import { useHomeOpens } from '@/features/v2-home/hooks/useHomeOpens'
import { useInAppFriends } from '@/features/v2-friends/hooks/useInAppFriends'
// 🔴 TEMPORARY (#249) — #248 removes this import and its one <TeamPreviewResetBadge /> below.
import { TeamPreviewResetBadge } from '@/features/v2-team-preview/TeamPreviewResetBadge'

type Props =
  | { teamAuthed: false; gateError: string | null }
  | { teamAuthed: true; returning: boolean }

export const getServerSideProps: GetServerSideProps<Props> = async (ctx) => {
  ctx.res.setHeader('Cache-Control', 'no-store, must-revalidate')
  if (!isV2Authenticated(ctx.req)) {
    const gateError = typeof ctx.query.gate_error === 'string' ? ctx.query.gate_error : null
    return { props: { teamAuthed: false, gateError } }
  }
  // ปีชง 2570 (revision 0.13): the page's return cookie → draw the return screen from the first frame
  return { props: { teamAuthed: true, returning: ctx.req.cookies?.[TAISUI_RETURN_COOKIE] === '1' } }
}

function V2Entry({ returning }: { returning: boolean }) {
  const router = useRouter()
  const { status, showLoading, identityStuck } = useV2AuthGate()

  // #246 — identity limbo (authed session, no MEMBER_ID) never leaves 'loading'; the skeleton would spin
  // forever. After the timeout, offer re-login instead of an infinite skeleton. Checked BEFORE showLoading
  // so the escape wins once limbo is stuck. 🔴 remove this and e2e/self-heal + the hook test go RED.
  if (identityStuck) return <ScreenIdentityStuck callbackUrl="/v2" />

  // Pre-mount hydration fence (useHasMounted → useEffect → setState after paint, so this frame ALWAYS
  // reaches the user at least once — μุน measured it). Gate LOGIC unchanged (บอง 🔒 — do not touch
  // useHasMounted / no useLayoutEffect); only WHAT it renders changes: HomeSkeleton (menu+header+grey
  // zones) instead of the white AuthLoadingGate → that last frame is no longer blank (P1: 0 white frames).
  if (showLoading) return returning ? <ReturnLoading /> : <HomeSkeleton />

  if (status === 'anon') {
    // the login did not finish: forget the way back
    if (returning) clearReturnCookie()
    // คนใหม่ (เอ็ม 2026-10-15 "ทำเลย"): จบหน้าแนะนำ → ลองหาธาตุฟรี (ไกด์บังคับกด) → ค่อยสมัคร · คนเก่ากดทางลัดเข้าสู่ระบบ
    return (
      <OnboardingCarousel
        lastLabel="ลองหาธาตุของคุณฟรี"
        onComplete={() => router.push('/v2/element-finder?newcomer=1')}
        onLogin={() => router.push('/v2/login')}
      />
    )
  }

  // status === 'authed' → hand off to the home router (returning→home / no-chart→register, gap C).
  // Pass status down: useV2AuthGate is imported directly HERE (in pages/v2) per the discovery ban;
  // useV2Home takes status, it must not wrap useV2AuthGate itself.
  return <V2HomeRoute status={status} returning={returning} />
}

// Authed home: goo's useV2Home does the gap-C routing (has-chart→home / no-chart→/v2/register,
// loop-safe) + yields greeting + compute-source; useV2Logout gives the logout action Lamun's confirm
// modal calls; useMascotFromCompute → character path (null → 01.webp fallback). Lamun's V2HomeScreen is
// presentational (props only). All hooks are called unconditionally before the loading branch.
function V2HomeRoute({ status, returning: fromServer }: { status: AuthStatus; returning: boolean }) {
  // useV2Home is the SINGLE owner of the /api/user fetch (#165): it yields the routing/greeting/compute
  // AND the header `profile` + the fetched `user` row, so useHomeFortune reuses that row instead of firing
  // a second UserGetById.
  const { redirecting, greeting, computeSource, profile, user, loading } = useV2Home(status)
  const { logout } = useV2Logout()
  // ล็อกอินแล้ว = ไม่ใช่คนใหม่อีก → หน้าหาธาตุกลับเป็นแบบปกติ (ไม่มีไกด์ / CTA ไม่พาไปล็อกอิน) · วันเกิดยังเก็บไว้ให้หน้าสมัคร
  useEffect(() => endNewcomerGuide(), [])
  // ลิงก์รับคอร์ส (/course/redeem?code=) ที่เปิดตอนยังไม่ล็อกอิน — ล็อกอินเสร็จตกที่นี่ → พากลับไปรับคอร์สต่อ (เอ็ม 2026-10-21)
  useEffect(() => {
    try {
      if (window.localStorage.getItem(COURSE_REDEEM_KEY)) window.location.assign("/course/redeem")
    } catch { /* storage ปิด */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // ปีชง 2570: logged in from /taisui-2570 → back there once the chart exists (no chart → register first).
  // Revision 0.13: while the marker (or the server-read cookie) is set, ReturnLoading stands in for home
  // from the first frame, so the member never sees home before the page.
  const [returning, setReturning] = useState(() => fromServer || hasReturnMarker())
  useEffect(() => {
    if (!returning) return
    const t = setTimeout(() => { clearReturnCookie(); setReturning(false) }, 15000) // the user row never came: show home after all
    return () => clearTimeout(t)
  }, [returning])
  useEffect(() => {
    if (!user) return
    if (!hasReturnMarker() && !fromServer) { if (returning) setReturning(false); return }
    // revision 0.15: a member without a chart goes back too; the page takes the birth and saves it
    // the marker holds the packet code; the cookie alone (storage lost) still knows where to go
    const to = takeReturnPath() ?? (fromServer ? '/taisui-2570' : null)
    if (to) window.location.assign(to)
    else if (!isBirthProfileComplete(user as Parameters<typeof isBirthProfileComplete>[0])) window.location.replace('/v2/register')
    else setReturning(false)
  }, [user, fromServer, returning])
  // แผนชีวิตปีใหม่ 2570: logged in from /v2/newyear → back there at once. Unlike the ปีชง return this does not
  // wait for the chart: the page takes a typed birth, and the birth the visitor typed rides along in storage.
  useEffect(() => {
    if (takeNewYearReturn()) window.location.assign(NEWYEAR_PATH)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Zone 1 — daily-fortune + persona data seam. Called unconditionally (before the loading branch) so
  // hook order is stable; graceful by design (no user / bazi error → fortune/persona=null → cards show
  // fallback). Consumes the shared `user` (no second fetch). ONE BFF call returns both fortune and persona.
  // Pass the user-loading signal (loading.profile = user row in flight) so the fortune card holds its
  // skeleton while the row is still coming instead of flashing "no fortune today" (μุน's catch). This is
  // the SOURCE fix — the hook now reports loading honestly on its own, so the screen no longer has to
  // compose `fortuneLoading || loading.profile` as a belt.
  const { fortune, persona, loading: fortuneLoading, person: fortunePerson } = useHomeFortune(user, loading.profile)
  // ชิป QI ข้างป้ายระดับ (Home v3 รอบแรก · ข้อ 1): อ่านกระเป๋าหลัง user row มาแล้วเท่านั้น — เรียกไม่มีเงื่อนไข
  // (ก่อน branch ของ loading) ให้ลำดับ hook คงที่ · null = อ่านไม่ได้ → จอไม่โชว์ชิป ไม่โชว์ 0 ปลอม
  // slice 3: the same wallet read also decides the FOMO lines (+N ฟรี on the chip, the check-in streak strip)
  const { qi, fomo: qiFomo } = useHomeQi(!!user && !loading.profile)
  // slice 4: a FREE member's daily free use (cards · เซียมซี · phone reading), for the orange strip and ฟรีวันนี้
  const freeToday = useHomeFreeUse(!!user && !loading.profile)
  // slice 7: the missions board's five-element goal, for the strip's green goal message
  const missionGoals = useHomeElementGoal(!!user && !loading.profile)
  // slice 10: FOMO 02 — today's count of members who opened their fortune, read once the member's own card is in
  const opens = useHomeOpens(!!user && !loading.profile && !fortuneLoading && !!fortune)
  // slice 34: the อัพเกรด -50% pill, the popup's own offer for a member it would move up
  const upgradeOffer = useUpgradeOffer(loading.profile ? null : profile)
  // slice 11 · FOMO 04 — read once the member is known; a failed read shows no line
  const inAppFriends = useInAppFriends(!!user && !loading.profile)

  // Mascot glyph = `${นักษัตร}-${ธาตุ}`. The year นักษัตร comes from the compute payload (the birth-year
  // zodiac — unambiguous, both engines agree), but the day-master ธาตุ comes ONLY from bazi's persona
  // (pdf-dev — the SAME engine as หน้า "ดวงของฉัน"), never from the mootech-be compute element. This
  // keeps the glyph, the ธาตุ text and the card gradient on ONE engine's element, tracks edit-birth
  // live, and never flashes the stale/other-engine element. While persona is still loading the element
  // is null → useMascot returns null → the neutral 01.webp fallback shows (not a wrong-element mascot).
  const mascot = useMascot(animalFromCompute(computeSource), persona?.elementTh ?? null)
  const mascotCharacter = mascot?.character ?? '/images/v2/mascot/01.webp'

  // Gate ONLY on an active redirect (no-chart user → /v2/register): render nothing home-shaped while that
  // route change is in flight so home does not flash. The data-loading wait is GONE — a settled-authed
  // user renders the home shell immediately (menubar/header present from frame 1), and `loading` tells
  // Lamun's screen which zones are still grey. This is the P1 fix: no full-screen white gate on data load.
  if (redirecting) return <AuthLoadingGate />
  if (returning) return <ReturnLoading />

  return (
    <V2HomeScreen
      greeting={greeting}
      mascotCharacter={mascotCharacter}
      onLogout={logout}
      fortune={fortune}
      fortuneLoading={fortuneLoading}
      fortunePerson={fortunePerson}
      // Per-zone loading (goo → Lamun seam): true = data not in → grey block for that zone (❌ not the
      // 01.webp fallback). profile un-greys when the user row lands; mascot waits for the chart.
      loading={loading}
      // Header seam (กติกา ค): the AVATAR input from the single user fetch. μุน's V2HomeScreenProps
      // declares `profile?` (optional, safe default) — this pass compiles once #180 lands.
      profile={profile}
      // Header BADGE input (#384). `profile` now carries the three-valued verdict itself (#383 added
      // `isPaid` + `tier` to HomeProfile), so home reads the SAME seam the other five screens read and the
      // tier NAME reaches this screen too — PLUS/PRO, not just "สมาชิก".
      //
      // 🔴 It deliberately does NOT read `profile.showUpgrade`, and that field is gone as of this PR. It was
      // a boolean, so "we could not determine the tier" had no value to be, and it was spent as "not paid":
      // on an /api/user error the hook settles to phase 'home' with `user: null` (lib/home/loading.ts:27 →
      // loading.profile false), the header un-greyed, and a PAYING member was shown "อัพเกรด".
      membership={profile}
      upgradeOffer={upgradeOffer}
      qi={qi}
      qiFomo={qiFomo}
      freeToday={freeToday}
      missionGoals={missionGoals}
      opensToday={opens?.members ?? null}
      friendsOpened={opens}
      ranWithMe={inAppFriends?.ranWithMe ?? null}
      // ธาตุ line: element ← the compute/mascot source FIRST (so text ธาตุ matches the character),
      // then FALL BACK to bazi's persona.elementTh — defense-in-depth after the compute path proved
      // fragile in prod (the toComputeSource envelope bug hid the element). persona.elementTh is the
      // same day-master element from a verified-live path, so the row still renders even if the compute
      // chain is momentarily null. strength band ← persona; null band → Lamun's ElementLine drops the
      // "·". No loading prop: element is settled by the time home renders (behind AuthLoadingGate).
      element={{
        elementTh: resolveGreetingElementTh(computeSource, persona?.elementTh),
        strengthLabel: persona?.strengthLabel ?? null,
      }}
    />
  )
}

export default function V2HomePage(props: Props) {
  if (!props.teamAuthed) {
    return <V2GateForm gateError={props.gateError} />
  }
  // 🔴 TEMPORARY (#249): the team's reset control is mounted HERE, inside the `teamAuthed` branch,
  // so it exists only for a request the SERVER already verified against V2_PREVIEW_KEY — it is not
  // conditional on anything the client could flip. /v2 is also the one screen the team always comes
  // back to, so the control is findable without anyone being told a URL. #248 deletes these lines.
  //
  // #Bug4 (00f026e) — kept through this revert: the badge resets first-run, so it must never render on
  // production even for a gate-authenticated team session. Non-production only, until #248 deletes it.
  return (
    <>
      <V2Entry returning={props.returning} />
      {process.env.NODE_ENV !== 'production' && <TeamPreviewResetBadge />}
    </>
  )
}
