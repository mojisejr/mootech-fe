// features/v2-service/components/CompatibilityScreen.tsx — ดวงสมพงศ์ Slice 1, V3 UI (Figma 480:4549 / 636:18451).
// COMPOSES goo's useCompatibility (the locked logic seam) — every data-testid from his skeleton is preserved
// so his run-compatibility anchor still asserts the contract THROUGH this real UI. One screen, TWO states
// (differ only in row 2 + the button colour), NOT two screens.
//
// DELIBERATE divergences from Figma, by ฟีม's ruling (2026-07-29) — recorded here + in evidence, like ซินแส #145:
//  • hero "เช็คความสมพงศ์" (Figma, ค์) → "เช็คความสมพงศ์" (ศ์) · tagline "ด้านความความรัก" (Figma, doubled
//    "ความ") → "ด้านความรัก". Figma still shows the typos; these strings INTENTIONALLY differ, ฟีม-ordered.
//  • person1 "แก้ไข" (edit your own birth info) is in the Figma but NOT in Slice 1's real-work list (select +
//    create only; no self-edit API is wired). Rendered per Figma; wired to a placeholder "เร็วๆ นี้" sheet so
//    it is honest (never a dead-silent button), pending บอง's call on where self-edit lands.
import { useEffect, useRef, useState } from 'react'
import Head from 'next/head'
import Image from 'next/image'
import Link from 'next/link'
import { backLinkClick } from "@/features/v2-shell/go-back"
import { SHOP_HREF } from '@/features/v2-shop/upgrade-cta'
import { useRouter } from 'next/router'
import { Menubar } from '@/features/v2-shell/components/Menubar'
import { TopBarBell } from '@/features/v2-shell/components/TopBarBell'
import { TopBarAvatar } from '@/features/v2-shell/components/TopBarAvatar'
import { LogoutModal } from '@/features/v2-shell/components/LogoutModal'
import { LoadingScreen } from '@/features/v2-shell/components/LoadingScreen'
import { AuthLoadingGate } from '@/features/v2-shell/components/AuthLoadingGate'
import { useV2Logout } from '@/features/auth/hooks/useV2Logout'
import { useCookies } from 'react-cookie'
import { CookieKey } from '@/constants/cookie-key'
import { MemberWithFriendGetDetailApi } from '@/constants/api/api-member-with-friend-get-detail'
import { friendDetailToEditForm, createdFriendToSelectInput, type EditFriendForm, type FriendEditDetail, type CreatedFriendRow } from '../compatibility-api'
import { useCompatibility, type CompatPerson, type SelectFriendInput } from '../hooks/useCompatibility'
import { useCurrentUser } from '@/lib/auth/use-current-user'
import { AuthRequiredCard } from '@/features/auth/components/AuthRequiredCard'
import { useColleagueCandidates } from '../hooks/useColleagueCandidates'
import { readWorkCompareResult, type WorkCalcFailure } from '../work-compare-call'
import { V2MatchingWorkCreateApi } from '@/constants/api/api-v2-matching'
import { useQuota } from '../hooks/useQuota'
import { compatQuotaBlockedLines } from './compat-quota-copy'
import { useCalcCooldown } from '../hooks/useCalcCooldown'
import { QuotaLine } from './QuotaLine'
import { calculateCompatibility, type CompatCalcErrorReason } from '../hooks/useCompatibilityResult'
import { COLLEAGUE_ROLES, DEFAULT_COLLEAGUE_ROLE, type CompatibilityConfig, type MatchingType } from '../compatibility'
import { formatCompatBirth } from './compat-format'
import { COMPAT_CALC_LOADING, workCalcLoading } from './compat-loading-copy'
import { CompatSelectFriendModal } from './CompatSelectFriendModal'
import { IN_APP_LABEL, lookBackLine } from '@/features/v2-friends/in-app'
import { useInAppFriends, useLinkInAppFriend } from '@/features/v2-friends/hooks/useInAppFriends'
import { FriendFomoRow } from '@/features/v2-friends/components/FriendFomoRow'
import { AddFriendSheet } from './AddFriendSheet'
import { ComingSoonSheet } from './ComingSoonSheet'

function BackChevron() {
  return (
    <svg viewBox="0 0 20 20" className="size-6" fill="none" aria-hidden>
      <path d="M12.5 5 7.5 10l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
function Sparkles() {
  // Figma 480:5356 "Sparkles" 37×37 — exported asset (animated GIF from the file), never redrawn.
  return <img src="/images/v2/compat/sparkles.gif" alt="" width={37} height={37} className="size-[37px] object-cover" aria-hidden />
}
function RowChevron({ className = '' }: { className?: string }) {
  // Figma "Component" 20×20 chevron asset (720:24144 / 720:27790) — the same glyph on empty and filled rows.
  return <img src="/images/v2/compat/chevron.svg" alt="" width={20} height={20} className={`size-5 shrink-0 ${className}`} aria-hidden />
}

// one profile row — Figma 636:18668 (filled) / 636:17787 (empty). `variant` picks the surface + empty CTA.
function ProfileRow({ person, loadingDob, onEdit, onPick, onChangePerson, editBusy, testId, emptyLabel }: {
  person: CompatPerson | null
  loadingDob?: boolean
  /** #585 — optional: the three co-worker rows swap the PERSON in a slot and never edit their data, so
   *  they pass no edit handler at all rather than one that opens something the frame does not show. */
  onEdit?: () => void
  onPick?: () => void
  /** #266 — when present the row shows TWO actions, because it HAS two: pick a different person, and
   *  change this person's data. Absent (row 1) keeps the single control it always had. */
  onChangePerson?: () => void
  /** the friend's data is being read before the edit sheet can open — the control says so itself (#265) */
  editBusy?: boolean
  /** #585 — was the two-value union of the single-pair screen. Widened for the three co-worker slots,
   *  whose ids are `compat-candidate-0..2`. Every child id is DERIVED from this one below, so three rows
   *  can no longer answer to the same selector — a duplicate testid does not fail, it makes the first row
   *  answer for all of them. */
  testId: string
  emptyLabel?: string
}) {
  if (!person) {
    // empty state (person2 only) — lemon-chiffon pill, dashed "+" circle, sapphire uppercase CTA
    return (
      // Figma 636:17787 / 720:25539 profile-row (ว่าง): h60 (py10) · r56 · bg #F9F4F0 · pl10 pr16 · วงกลม dashed 40 · label 16 bold #1455A4 · chevron 20
      // (แถวที่มีคนแล้วสูง 74 — แถวว่างเตี้ยกว่าตามเฟรม ไม่ใช่ 74 เท่ากันหมด)
      <button type="button" onClick={onPick} data-testid={testId} className="flex h-[60px] w-full items-center gap-3 overflow-hidden rounded-[56px] bg-[#F9F4F0] py-2.5 pl-2.5 pr-4 text-left">
        <span className="grid size-10 shrink-0 place-items-center rounded-full border border-dashed border-[#1455A4] bg-white text-[#1455A4]">
          <svg viewBox="0 0 18 18" className="size-[18px]" fill="none" aria-hidden><path d="M9 3.75v10.5M3.75 9h10.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </span>
        <span data-testid={`${testId}-empty`} className="min-w-0 flex-1 truncate text-[16px] font-bold uppercase leading-6 text-[#1455A4]">{emptyLabel}</span>
        <RowChevron />
      </button>
    )
  }
  const isP1 = testId === 'compat-person1'
  return (
    // #266 — two actions need the horizontal room the single one did not: measured at 393, the friend's
    // birthdate was being pushed onto a second line and breaking after the "·", leaving the separator
    // dangling. Right padding drops to 8px only on the two-action row; the buttons' own inset supplies the
    // visual gutter, and rows with one action keep the original 24px.
    // #276 — THE ACTIONS TAKE THEIR OWN LINE WHEN THE BIRTHDATE CANNOT FIT BESIDE THEM. Measured, not
    // guessed: at 320 the text column gets 76px and the birthdate needs 147.6px, so it is short by 71.6px —
    // more than every scrap of padding on the row put together. The only way to give it that room is to stop
    // the two 44px targets from sharing the line, and 44 is the tap-target floor #249 established, so they
    // cannot shrink either.
    // #414 — WHAT DECIDES IS THE BIRTHDATE'S WIDTH, NOT THE VIEWPORT'S. #276 wrote that rule as
    // `min-[360px]:flex-nowrap`, and 360 was a guess: the text column measures exactly (viewport - 244)px at
    // every width tested, so a 147.6px birthdate runs out of room at 391.6 — not at 360. Everything from 360
    // to 391 kept the actions on the line and broke the date instead, leaving "23 พ.ย. 2538 ·" with the
    // separator dangling at 360-390, and an orphaned "น." at 391. That is the whole of #414, and it is the
    // same defect #276 fixed, still shipping, one pixel range over.
    // So the number here is the one that actually decides — `min-w-[148px]` is what the rendered birthdate
    // needs (147.6px, measured at DPR 2 with the real font) — and the wrap follows the CONTENT: whenever the
    // row cannot give the text column that much, the actions go to their own line, exactly as they already
    // do at 320. No viewport appears in this rule at all, so there is no width left for the next date to
    // land on the wrong side of.
    // 🔴 KNOWN, MEASURED, AND OUT OF SCOPE: 147.6px is THIS date, not the column. All twelve abbreviated
    // months were measured (harness header carries the table): the widest is เม.ย. at 150.3px and the
    // runner-up is พ.ค. at 148.1px, so 148 leaves ten months with room and two without. After this change
    // the actions sit beside the text from 392 up, where the column is (viewport - 244), so what is left
    // broken is exactly: เม.ย. at 392/393/394, and พ.ค. at 392 alone — a one-pixel window. `min-w-[151px]`
    // is the value that closes every month, at the cost of making 393 wrap for everyone, which is the
    // trade #414's DoD is not allowed to make. Filed as its own ticket.
    // Leaving the dob wrappable (no `whitespace-nowrap`) is deliberate for exactly those cases: a second
    // line is ugly, a birthdate clipped by this row's `overflow-hidden` would be silent.
    // (The month figures are ตู๋'s, from reviewing this PR, re-run by me and agreeing to 0.1px. My own
    // first list of "wide" months was arrived at by counting glyphs and had มี.ค. in it — it is 146.3px,
    // one of the narrowest. Character count is not width.)
    // Figma 720:27969 profile-row: ตัวเรา bg #ECF0FD pl12 pr24 · คนอื่น bg #F9F4F0 pl10 pr16 · h74 · r56 · gap12
    <section data-testid={testId} className={`flex min-h-[74px] w-full flex-wrap items-center overflow-hidden rounded-[56px] py-2 ${isP1 ? 'bg-[#ECF0FD] pl-3' : 'bg-[#F9F4F0] pl-2.5'} ${onChangePerson ? 'gap-x-2 gap-y-1 pr-2' : isP1 ? 'gap-x-3 gap-y-1 pr-6' : 'gap-x-3 gap-y-1 pr-4'}`}>
      <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-[#DAE2FF] text-[16px] font-bold text-[#3758F9]">
        {person.imageProfile
          ? <Image src={person.imageProfile} alt="" fill sizes="40px" style={{ objectFit: 'cover' }} />
          : <span>{person.name.trim().charAt(0) || '?'}</span>}
      </span>
      {/* #414 — min-w is the birthdate's width, so the row wraps on CONTENT instead of on a viewport guess.
          Row 1 gets the same floor as row 2 on purpose: it is the same column showing the same kind of
          string, and its own birthdate was breaking with the same dangling "·" at 320/359/360 (measured).
          Two rules for one column is what let this defect ship twice. */}
      <div className="flex min-w-[148px] flex-1 flex-col justify-center gap-1 text-v3-navy">
        <p data-testid={`${testId}-name`} className="truncate text-[16px] font-bold leading-6">{person.name}</p>
        {loadingDob
          ? <span data-testid={`${testId}-dob-loading`} className="h-[14px] w-32 animate-pulse rounded bg-v3-ghost-white brightness-95" aria-hidden />
          : <p data-testid={`${testId}-dob`} className="text-[14px] font-normal leading-[22px]">{person.inApp ? IN_APP_LABEL : formatCompatBirth(person.dob, person.time)}</p>}
        {isP1 && <span data-testid="compat-person1-time" className="sr-only">{person.time}</span>}
      </div>
      {/* #266 — the label now matches what the control does. "แก้ไข" on this row used to open the
          pick-someone-else modal: the screen said one thing and did another, which is the same class of
          defect #263 removed from the message below. Two actions, two labels, two testids.
          min-w/min-h 44: two small text targets side by side is exactly where #249's 41px tap-target
          failure came from — measured at 393 and 320, not eyeballed. */}
      {/* #276/#414 — `ml-auto` keeps the actions on the reading edge in BOTH arrangements: beside the text
          it changes nothing (the text column already grows into the space), and on a wrapped line it pushes
          them right, which is what `w-full justify-end` was doing before. It replaces that pair because
          `w-full` forced the wrap by itself — the row could never put the actions beside the text no matter
          how much room there was, so the layout needed a viewport rule to undo it. */}
      <div className="ml-auto flex shrink-0 items-center">
        {/* Figma 720:27784 / 720:28016 — a FILLED co-worker row carries only the 20px chevron on the right
            (same asset as the empty row); the love row (#266) keeps its two text labels because it has two
            actions. Both keep the `-change` testid + an accessible name. */}
        {onChangePerson && !onEdit && (
          <button
            type="button" onClick={onChangePerson} data-testid={`${testId}-change`} aria-label="เปลี่ยนคน"
            className="grid min-h-[44px] min-w-[44px] place-items-center"
          >
            <RowChevron />
          </button>
        )}
        {onChangePerson && onEdit && (
          <button
            type="button" onClick={onChangePerson} data-testid={`${testId}-change`}
            className="grid min-h-[44px] min-w-[44px] place-items-center text-[14px] font-bold leading-5 text-v3-text-muted"
          >
            เปลี่ยน
          </button>
        )}
        {onEdit && (
        <button
          type="button" onClick={onEdit} disabled={editBusy} aria-disabled={editBusy}
          data-testid={`${testId}-edit`}
          className={[
            'grid min-h-[44px] min-w-[44px] place-items-center text-[14px] font-bold leading-5',
            editBusy ? 'cursor-not-allowed text-v3-text-muted' : 'text-v3-sapphire',
          ].join(' ')}
        >
          {editBusy ? 'กำลังโหลด…' : 'แก้ไข'}
        </button>
        )}
      </div>
    </section>
  )
}

// #263 — ONE MESSAGE PER CAUSE. The screen used to say "คำนวณไม่สำเร็จ ลองอีกครั้ง" for every failure,
// which invites a retry — and on the quota path a retry is exactly what costs the user more (measured on
// prod: 454 people burned past their ceiling by tapping again). goo's seam hands over WHY it failed; the
// words are this file's job, and the RAW BE message is never shown (it still claims "ต่อวัน" and predates
// the 100 ceiling — #263).
//
// 'navigate' is NOT one of goo's reasons: it is the local catch below, where the calc SUCCEEDED and only
// the router failed. It gets its own copy because it is the one failure where the quota is already spent
// and the result already exists server-side — telling that user to "ลองอีกครั้ง" would charge them twice
// for a reading they can already open from "ดูดวงสมพงศ์ล่าสุด".
//
// tone picks colour + live-region role, and it is a claim about the user's situation, not decoration:
//   'retry'   red   + role=alert  — something is broken and tapping again may genuinely fix it
//   'blocked' navy  + role=status — nothing is broken; this is a fact about your account or your result,
//                                   and there is somewhere to go. Red here would read as "you did something
//                                   wrong", and the only repair the screen offers is the retry we are
//                                   trying to stop. v3-navy is the existing heading token — no new colour.
// #585 ก้อน 4 — the colleague lane refuses for FIVE reasons the single-pair lane never had, and each
// gets its own entry below. `WorkCalcFailure` already contains 'network' and 'system', which the pair
// lane also produces, so the union does not double them up.
type CompatFailure = CompatCalcErrorReason | 'navigate' | WorkCalcFailure

// Every case is authored as TWO lines on purpose. At 393 the paragraph is ~345px of centred 14px Thai, and
// a single long sentence wraps wherever it lands — the captured frames had it breaking mid-phrase
// ("ลองอีก / ครั้งได้เลย", "ลองอีก / ครั้ง"). Both unit and e2e were green through that: the STRING was
// right and only the line-break was wrong, which is a thing no assertion on textContent can see. Choosing
// the break here means the headline is always one line and the guidance is always the second.
const CALC_ERROR_COPY: Record<CompatFailure, { tone: 'retry' | 'blocked'; lines: [string, string] }> = {
  // 🔴 #557 — THE LINES FOR `quota` ARE NO LONGER HERE. They are built by compatQuotaBlockedLines() from
  // the reset date the server sends, because this entry is where the bug kept coming back: it read
  // "สำหรับปีนี้" (justified by a BE fact that #358 Phase 6 retired), then "สำหรับเดือนนี้", and neither
  // spelling could go red when the window under it moved. The placeholder below is never rendered — the
  // render site calls the function — and exists so the Record still covers every CompatFailure and a new
  // failure kind cannot be added without meeting this one.
  quota: { tone: 'blocked', lines: compatQuotaBlockedLines() },
  // "ไม่ใช่ข้อมูลของคุณผิด" is the house phrasing for our-fault failures (ElementResultScreen.tsx:403).
  // Without it people go and re-edit their friend's birth date, which was never the problem.
  // ✓ retrying here is free: BE writes the quota row only after a successful calculation
  // (matching.service.ts — userMatchingRepository.save sits inside `if (resultMatching && result)`),
  // so a 5xx costs nothing and "ลองอีกครั้งได้เลย" is not an invitation to pay twice.
  system: { tone: 'retry', lines: ['ระบบขัดข้องชั่วคราว', 'ไม่ใช่ข้อมูลของคุณผิด ลองอีกครั้งได้เลย'] },
  // Deliberately NOT "คำขอยังไม่ถูกส่ง สิทธิ์ของคุณยังไม่ถูกใช้" — with no response back we cannot know
  // whether BE processed it (timeout especially), and this ticket exists to stop the screen from claiming
  // things it does not know.
  network: { tone: 'retry', lines: ['เชื่อมต่อไม่ได้', 'ตรวจสัญญาณอินเทอร์เน็ตแล้วลองอีกครั้ง'] },
  navigate: { tone: 'blocked', lines: ['คำนวณเสร็จแล้ว แต่เปิดหน้าผลไม่สำเร็จ', 'ดูผลของคุณได้ที่ "ดูดวงสมพงศ์ล่าสุด" ด้านล่าง'] },

  // identity (409) — session ที่เซ็นแล้ว ≠ MEMBER_ID cookie (ล็อกอินค้างคนละบัญชี): หน้าจออ่านเพื่อนจาก cookie
  // แต่คำนวณยึด session → เพื่อนหาไม่เจอ. 'blocked' เพราะกดซ้ำไม่ช่วย ต้องออก-เข้าระบบใหม่ให้ตรงบัญชีก่อน (เอ็ม 2026-09-23)
  identity: { tone: 'blocked', lines: ['บัญชีไม่ตรงกัน (ล็อกอินค้าง)', 'ออกจากระบบแล้วเข้าสู่ระบบใหม่ แล้วลองอีกครั้ง'] },

  // ── #585 ก้อน 4, the colleague lane's own refusals ────────────────────────────────────────────────
  //
  // 🔴 EVERY LINE BELOW IS SHORT BECAUSE IT WAS MEASURED, NOT BECAUSE IT READS SHORT. The two-line
  // contract this Record is authored to (see the note above it) is invisible to textContent, so the first
  // draft of these five was asserted green while three of them wrapped to a third visual line —
  // engine-down at ALL THREE widths, breaking "ลองอีกครั้ง / ได้เลย" exactly like the frames #263 caught.
  // `harness/585-measure-error-lines.mjs` counts client rects per line box at 320/360/393; the numbers are
  // in the PR. Anyone editing these words runs it again, because reading them will not show this.
  //
  // 🔴 `engine-down` IS THE REASON THIS BLOCK IS SPELLED OUT INSTEAD OF FOLDED INTO `system`. It is a
  // retry — our fault, free to press again — and it must never share words with `quota`, which is a
  // blocked. Those two reading the same is the defect mootech-fe#593 just removed one layer down, where a
  // database failure reached the user as "โควตาเต็ม". Written as its own entry, with its own sentence, so
  // that merging them is an edit somebody has to make on purpose and a test can see.
  'engine-down': { tone: 'retry', lines: ['ระบบคำนวณไม่พร้อม สิทธิ์ของคุณยังอยู่', 'ไม่ใช่ข้อมูลของคุณผิด ลองอีกครั้งได้เลย'] },

  // Not `tone: 'retry'` — pressing again with the same list cannot work, so red-and-retry would be a lie.
  // It names WHICH list to fix, because "ไม่พบเพื่อนร่วมงาน" alone leaves the person staring at three rows
  // that all look fine.
  'no-friend': { tone: 'blocked', lines: ['มีคนที่ไม่อยู่ในรายชื่อของคุณแล้ว', 'เอาคนนั้นออกแล้วเลือกใหม่จากรายชื่อ'] },

  // 🔴 THE ONE CASE WHERE "ไม่ใช่ข้อมูลของคุณผิด" WOULD BE FALSE. The house phrasing for our-fault failures
  // is deliberately absent: this one IS the user's data, they can complete it, and sending them away with
  // "ไม่ใช่ข้อมูลของคุณผิด" would leave the only fixable failure on this screen looking unfixable.
  'unusable-birth': { tone: 'blocked', lines: ['มีคนที่ยังไม่มีวันเกิดครบ', 'เติมวันเกิดให้ครบแล้วกดใหม่'] },

  // Reachable only if the screen sends more than the slots allow, so it is half ours — but the sentence
  // that helps is still the one the user can act on.
  'too-many': { tone: 'blocked', lines: ['เลือกได้สูงสุด 3 คน', 'เอาออกให้เหลือ 3 คนแล้วกดใหม่'] },
}

export function CompatibilityScreen({ config }: { config: CompatibilityConfig }) {
  const { status: authStatus } = useCurrentUser() // 'loading' | 'authed' | 'anon'
  const c = useCompatibility(config)
  const { logout } = useV2Logout()
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [selectOpen, setSelectOpen] = useState(false)
  // #585 ก้อน 3 — WHICH slot is asking for a person, or null when nothing is asking. A boolean would not
  // survive three rows: the modal has to hand the chosen friend back to the row that opened it, and with
  // one flag every pick would land in the same place.
  const [slotOpen, setSlotOpen] = useState<number | null>(null)
  // Held for every kind so the hook's rules are not conditional; the love screen simply never renders the
  // rows that read it (a hook behind an `if` is the one thing React forbids outright).
  const candidates = useColleagueCandidates()
  const [addOpen, setAddOpen] = useState(false)
  // slice 11 (FOMO set 4) — friends in the app, one read for the picker and for 06.
  const inApp = useInAppFriends(authStatus === 'authed')
  const linkInApp = useLinkInAppFriend()
  const [inAppError, setInAppError] = useState<string | null>(null)
  const [inAppBusy, setInAppBusy] = useState(false)
  async function pickInApp(pairId: string, place: (input: SelectFriendInput) => void) {
    setInAppBusy(true)
    setInAppError(null)
    const out = await linkInApp(pairId)
    setInAppBusy(false)
    if (out.ok) { place({ id: out.friend.id, name: out.friend.name, picture_url: out.friend.picture_url }); return true }
    setInAppError(out.reason === 'quota' ? 'รายชื่อเพื่อนเต็มแล้ว ลบเพื่อนบางคนก่อน' : out.reason === 'no-birth' ? 'เพื่อนคนนี้ยังไม่ได้ใส่วันเกิดในแอป' : 'เลือกเพื่อนไม่สำเร็จ ลองใหม่อีกครั้ง')
    return false
  }
  // #266 — the edit flow, as three states rather than one boolean, because "loading the friend's data"
  // and "we could not load it" are NOT the same as "the sheet is open".
  //   🔴 The sheet is opened ONLY once real values are in hand. Opening it on a failed read would put an
  //   EMPTY form in front of the user, and saving that would overwrite the friend's real name/dob/surname
  //   with blanks — the same silent-erase class as the surname gap goo closed in the seam.
  const [editForm, setEditForm] = useState<EditFriendForm | null>(null)
  const [editLoading, setEditLoading] = useState(false)
  const [editLoadFailed, setEditLoadFailed] = useState(false)

  async function openEditFriend() {
    const friendId = c.person2?.id
    if (!friendId || editLoading) return
    setEditLoading(true)
    setEditLoadFailed(false)
    try {
      const detail = (await MemberWithFriendGetDetailApi(friendId)) as FriendEditDetail | null
      if (!detail || detail.error) throw new Error('detail-unavailable')
      setEditForm(friendDetailToEditForm(detail))
    } catch {
      setEditLoadFailed(true) // say it on the screen; never open a blank form (see above)
    } finally {
      setEditLoading(false)
    }
  }
  const [comingSoon, setComingSoon] = useState<string | null>(null)
  const router = useRouter()
  // 04's and 06's tap land here with ?with=<pairId>: fill that friend in once, on the love screen only.
  const withPair = typeof router.query.with === 'string' ? router.query.with : ''
  const withDone = useRef('')
  useEffect(() => {
    if (config.kind !== 'love' || !withPair || withDone.current === withPair || authStatus !== 'authed') return
    withDone.current = withPair
    void pickInApp(withPair, c.selectFriend)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withPair, authStatus, config.kind])
  // slice 19 — the friend page's pair buttons land here with ?friend=<my friend row id>: fill that friend in once,
  // read from my own list (a row that is not mine is simply not found). Love fills the pair; colleague the first slot.
  const withFriend = typeof router.query.friend === 'string' ? router.query.friend : ''
  const friendDone = useRef('')
  useEffect(() => {
    if (!withFriend || friendDone.current === withFriend || authStatus !== 'authed') return
    friendDone.current = withFriend
    void (async () => {
      try {
        const r = await fetch('/api/member-with-friend')
        const list = r.ok ? ((await r.json()) as Array<{ id?: string; name?: string; surname?: string | null; picture_url?: string | null; private?: boolean }>) : []
        const row = Array.isArray(list) ? list.find((f) => f?.id === withFriend && !f.private) : undefined
        if (!row?.id) return
        const input = { id: row.id, name: row.name ?? '', surname: row.surname ?? '', picture_url: row.picture_url ?? undefined }
        if (config.maxCandidates > 1) candidates.pickAt(0, input)
        else c.selectFriend(input)
      } catch { /* the member picks by hand */ }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withFriend, authStatus, config.kind])
  // #264 — identity straight from the cookie rather than waiting on person1's fetch: the two requests are
  // independent, and the indicator has no reason to arrive later than it has to.
  const [cookies] = useCookies([CookieKey.MEMBER_ID])
  const userId = (cookies[CookieKey.MEMBER_ID] as string) || ''
  const quota = useQuota(userId)
  // #265 — one minute between calculations, from the button that spends the quota.
  // #588 — scoped PER SCREEN (kind): a press on the colleague screen must not lock the couple screen's
  // button for a minute; the kind comes from the same route-validated config, so key and title cannot
  // disagree.
  const cooldown = useCalcCooldown(userId, config.kind)
  // สไลด์ 9 — บทบาทที่เลือกบนจอเพื่อนร่วมงาน (state ของจอ ไม่ใช่ของ hook: ไม่เปลี่ยนคำขอไป engine)
  const [role, setRole] = useState<MatchingType>(DEFAULT_COLLEAGUE_ROLE)
  const roleDef = COLLEAGUE_ROLES.find((r) => r.value === role) ?? COLLEAGUE_ROLES[1]
  // จอเพื่อนร่วมงาน: ป้ายช่อง/หัวชีทเปลี่ยนตามบทบาท ("เลือกเจ้านาย" …); จอคู่รักใช้ป้ายจาก config เหมือนเดิม
  const pickLabel = config.maxCandidates > 1 ? roleDef.pickLabel : config.pickLabel
  const [calculating, setCalculating] = useState(false)
  // #263: was a boolean ("did it fail?"). Now it carries WHICH failure, because that is what decides the
  // words. null = no failure showing.
  const [calcError, setCalcError] = useState<CompatFailure | null>(null)

  // #545 — "there is nothing left to fire this month", read from BOTH sources on purpose. The failed
  // attempt is the certain one; the pre-click indicator is the one that is already true BEFORE any error
  // exists, which is the case a user hits by spending their LAST allowance (the cooldown starts on the
  // press, the refusal only exists on the next one).
  const quotaSpent =
    calcError === 'quota' ||
    (quota.matching.state === 'known' && quota.matching.remaining === 0)
  // Fire-once latch. calculateCompatibility has NO in-flight guard of its own (it consumes the user's
  // matching quota + writes a log row), and the hook's comment hands that guard to THIS state machine.
  // A `calculating` state var alone is racy: a synchronous double-tap re-enters onViewResult before the
  // re-render, so its closure still sees calculating=false and fires twice. A ref latches in the SAME
  // tick → the second tap short-circuits. (D33: still fired from here, once — the call site is unchanged.)
  const firingRef = useRef(false)

  // The view-result flow (μุน's lane per goo's 2C note): fire the side-effecting calc ONCE, then cover the
  // whole form with the loader (2F/D30) so the wait shows here — where the heavy work actually is — instead
  // of behind the button. On success navigate to the result route; on error KEEP the user on this screen,
  // release the latch, and surface it (D34 — never strand on the loader, never navigate to a blank result).
  // #585 ก้อน 4 — the colleague lane's own press. It is a DIFFERENT call, a different wait and a different
  // destination from the pair lane below, and it does not reuse `calculateCompatibility`: that function
  // takes exactly two people and answers three failure reasons, while this one takes up to three and
  // answers seven. Widening it would have made the pair lane carry five refusals it can never produce.
  async function onCompareColleagues() {
    if (firingRef.current || cooldown.active) return
    const ids = candidates.chosen.map((p) => p.id).filter((id) => id !== '')
    // Nothing selected is not a failure to announce — the button is already disabled for it, and this is
    // the second-caller guard the pair lane's comment below describes.
    if (ids.length === 0) return
    firingRef.current = true
    cooldown.start() // start at the PRESS, same reason as the pair lane: a failed calc still cools down
    setCalculating(true)
    setCalcError(null)
    // ฟีม 2026-09-07: ส่งบทบาทไปให้ engine คำนวณแยก (BOSS/FRIEND/EMPLOYEE → boss/partner/subordinate ที่ BFF)
    const outcome = readWorkCompareResult(await V2MatchingWorkCreateApi(ids, role as 'BOSS' | 'FRIEND' | 'EMPLOYEE'))
    if (!outcome.ok) {
      firingRef.current = false
      setCalculating(false)
      setCalcError(outcome.reason)
      return
    }
    try {
      // ก้อน 5 built this route. Sending the user here before it existed is exactly why ฟีม ordered ก้อน 5
      // ahead of this chunk — a button that leads to a 404 is worse than a button that is not wired yet.
      const navigated = await router.push(`/v2/service/compatibility/work/${outcome.matchingId}`)
      if (!navigated) throw new Error('navigation-prevented')
    } catch {
      firingRef.current = false
      setCalculating(false)
      // The quota is already spent and the result already exists server-side, so this is 'navigate', not
      // a retry — identical reasoning to the pair lane.
      setCalcError('navigate')
    }
  }

  async function onViewResult() {
    if (!c.canViewResult || firingRef.current || !c.person1 || !c.person2) return
    // #265 — checked HERE as well as on the button's `disabled`, because `disabled` is a RENDERING of the
    // state, not the state. Today this line is unreachable from the button (React filters clicks on a
    // disabled control using its own props, so nothing in the DOM can get past it) and no test kills a
    // mutant that deletes it — said plainly in scripts/calc-cooldown.test.tsx rather than left to look
    // covered. It is here for the second caller: an Enter key, a retry link inside the #263 message, a
    // div styled as a button. Whoever adds that caller inherits this guard, and owes it a test.
    if (cooldown.active) return
    firingRef.current = true
    // Start the minute at the PRESS, not at the answer (done-cond). Two consequences, both wanted: a
    // calculation that FAILS still cools down — otherwise the quota-exhausted user, whom the copy tells
    // to wait, is the one person free to hammer the button — and the countdown is already running while
    // the loader is up, so it does not appear to start over when the loader lifts.
    cooldown.start()
    setCalculating(true)
    setCalcError(null)
    const res = await calculateCompatibility(c.person1, c.person2, c.matchingType)
    if (!res.ok) {
      firingRef.current = false
      setCalculating(false)
      setCalcError(res.reason) // #263 — carry goo's cause through; the copy map below turns it into words
      return
    }
    // The quota was ALREADY spent (calc succeeded). router.push returns a Promise; if the navigation is
    // rejected (a thrown getServerSideProps on the result route) OR cancelled (resolves false), an
    // un-awaited push would leave calculating=true + the latch closed → the user is stranded on the loader
    // FOREVER (ตู๋'s reported symptom; the real cause is here, not a calc throw — calc is fully try/caught).
    // So await it and, on any non-success, release the latch and fall back to the form with the error (D34).
    try {
      const navigated = await router.push(`/v2/service/compatibility/result/${res.matchingId}`)
      if (!navigated) throw new Error('navigation-prevented')
      // navigated OK → this screen is unmounting; keep the latch closed so nothing re-fires mid-navigate.
    } catch {
      firingRef.current = false
      setCalculating(false)
      // NOT 'system': the calc already succeeded and the quota is already spent. See CALC_ERROR_COPY.
      setCalcError('navigate')
    }
  }

  // 2F/D30+D32: while the calc is in flight, replace the whole form with the SAME loader + SAME copy (D35)
  // the result screen uses. Next's client-nav keeps this page mounted until the result route's data
  // resolves, then swaps to the result — which mounts already-loading with the identical loader. Same
  // component + copy means no content/copy swap across the two phases (the frame-level rAF trace in
  // run-compat-2f.ts checks role=status is present every frame across the handoff).
  // เอ็ม 2026-09-20: ยังไม่ login เดิม person1 resolve เป็น null เงียบๆ (ไม่มี error) → ผู้ใช้เห็นแค่ dropdown
  // เลือกโปรไฟล์ว่างๆ กดปุ่ม "ดูผลลัพธ์เลย" ไม่ติด งงว่าเกิดอะไรขึ้น. โชว์ gate พาไป /v2/login แทน.
  // If a cookie is lost while a form is ALREADY open, leave its entered fields in place: submit
  // explains the identity failure rather than silently discarding what the member just typed.
  // A signed session can hydrate before MEMBER_ID lands. Do not offer a picker with no userId.
  // The shared gate includes a bounded reload/re-login fallback after the global self-heal runway.
  if (authStatus === 'loading' && !addOpen && editForm === null) return <AuthLoadingGate timeoutMs={20000} />
  if (authStatus === 'anon') {
    return (
      <div data-testid="compat-screen" className="relative min-h-screen w-full overflow-x-hidden bg-v3-bg-cream font-ibm">
        <Head><title>{`${config.title} · MuMate`}</title></Head>
        <div className="relative z-10 mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-36 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <header className="flex items-center gap-2 py-2">
            <Link href="/v2/service" aria-label="ย้อนกลับ" className="grid size-8 shrink-0 place-items-center rounded-full text-v3-navy"><BackChevron /></Link>
            <h1 className="min-w-0 flex-1 truncate text-[24px] font-bold leading-8 text-v3-navy">{config.title}</h1>
          </header>
          <AuthRequiredCard testId="compat-auth-gate" message="เข้าสู่ระบบก่อนเพื่อดูดวงสมพงศ์" />
        </div>
      </div>
    )
  }

  if (calculating) {
    // #585 ก้อน 4 — the colleague lane names how many people are in flight; everything else about the
    // wait, including ฟีม's verbatim subtitle, is the same screen the pair lane and the result route show.
    const wait = config.maxCandidates > 1 ? workCalcLoading(candidates.chosen.length) : COMPAT_CALC_LOADING
    return <LoadingScreen title={wait.title} subtitle={wait.subtitle} />
  }

  // #585 ก้อน 3 — ONE name for "the form is ready", so the button, its colour and its label can never
  // disagree about it. The three-slot screen is ready at ONE co-worker, not three: Figma 720:27747 draws
  // the button ENABLED with a single slot filled and two still empty, so requiring all three would make
  // the empty slots mandatory — the opposite of that frame.
  const canProceed =
    config.maxCandidates > 1 ? c.person1 !== null && candidates.canCompare : c.canViewResult

  return (
    <div data-testid="compat-screen" data-matching-type={c.matchingType} className="relative min-h-screen w-full overflow-x-hidden bg-white font-ibm">
      {/* template literal = text node เดียว — กัน React แทรก <!-- --> ระหว่าง expression กับ text ใน <title> (SSR) */}
      <Head><title>{`${c.title} · MuMate`}</title></Head>
      {/* Figma 480:4550 "BG01 1" on a white page: a 365px box whose layers run 4.38% past its bottom (381px) — a
          cream radial ground, the sky (BG01-back), the clouds (BG01), both centred, then white from the top to
          solid at 50.131%. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[365px] select-none">
        <div className="absolute inset-x-0 top-0 h-[104.38%]">
          <div className="absolute inset-0" style={{ backgroundColor: '#FAF7F4', backgroundImage: 'radial-gradient(ellipse 50% 50% at 50% 50%, #FEFDFC 0%, #FAF7F4 100%)' }} />
          <Image src="/images/v2/bg/BG01-back.jpg" alt="" fill priority sizes="100vw" style={{ objectFit: 'cover', objectPosition: 'center' }} />
          <Image src="/images/v2/bg/BG01.png" alt="" fill priority sizes="100vw" style={{ objectFit: 'cover', objectPosition: 'center' }} />
          <div className="absolute inset-0 bg-gradient-to-b from-white/0 to-white to-[50.131%]" />
        </div>
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-md flex-col px-4 pb-36 pt-[max(0.75rem,env(safe-area-inset-top))]">
        {/* header — back · title · shared TopBar bell(→ full notifications) + avatar(→ โปรไฟล์)
            #3 (2026-09-13): avatar ต้องพาไปโปรไฟล์ (/v2/account) เหมือนจอผลลัพธ์/บริการอื่น — เดิมเปิดเมนูออกจากระบบ */}
        <header className="flex items-center gap-2 py-2">
          <Link href="/v2/service" aria-label="ย้อนกลับ" onClick={backLinkClick("/v2/service")} className="grid size-8 shrink-0 place-items-center rounded-full text-v3-navy"><BackChevron /></Link>
          <h1 data-testid="compat-title" className="min-w-0 flex-1 truncate text-[24px] font-bold leading-8 text-v3-navy">{c.title}</h1>
          <TopBarBell variant="solid" href="/v2/calendar/notifications" />
          <TopBarAvatar variant="sapphire" href="/v2/account" />
        </header>

        {/* hero — sparkles + heading + tagline (verbatim Figma; spelling flagged in the header comment).
            Figma 480:4549 spacing: 72px from the header row to the sparkles (header pb 24 + section 16 + 32),
            24px to the rows; content 327px wide at 393 (the 375px inner frame centred, px 24). */}
        <div className="flex flex-col items-center gap-2 px-[17px] pb-6 pt-16 text-center">
          <Sparkles />
          <h2 className="text-[32px] font-semibold uppercase leading-[1.5] text-v3-navy [word-break:break-word]">เช็กความสมพงศ์</h2>
          {/* #585 — the two lines come from the config, and they are two ELEMENTS, not one string with a
              <br>. The break is authored to fall between words; Thai has no word spaces, so a line the
              browser breaks on its own can split mid-word and every textContent assertion stays green
              while it happens. Two spans mean the break is a thing the test can point at. */}
          <p data-testid="compat-tagline" className="text-[16px] font-normal leading-6 text-v3-text-body [word-break:break-word]">
            <span className="block">{config.tagline[0]}</span>
            <span className="block">{config.tagline[1]}</span>
          </p>
        </div>

        {/* the two rows + button + link */}
        <div className="flex flex-col items-center gap-3 px-[17px]">
          {/* row 1 — คุณ (real user). loading → skeleton the whole row's name */}
          {/* #2 (2026-09-13): แถวตัวเรา (person1) ต้องแก้วันเกิดที่นี่ไม่ได้ — วันเกิดมาจากโปรไฟล์อย่างเดียว
              (แก้ที่หน้าโปรไฟล์เท่านั้น) จึงไม่ส่ง onEdit = ไม่มีปุ่ม "แก้ไข" บนแถวนี้ */}
          {c.loadingPerson1
            ? <div data-testid="compat-person1" className="flex h-[64px] w-full items-center gap-3 rounded-[56px] bg-v3-ghost-white py-3 pl-3 pr-6"><span data-testid="compat-person1-loading" className="size-10 shrink-0 animate-pulse rounded-full bg-white/60" /><span className="h-4 w-40 animate-pulse rounded bg-white/60" /></div>
            : <ProfileRow person={c.person1} testId="compat-person1" />}

          {/* ฟีม 2026-09-07 (สไลด์ 9) — chip เลือกบทบาทกลับมา (เฉพาะจอเพื่อนร่วมงาน). ไม่เปลี่ยนการยิง engine
              (ยังได้ครบ 3 มุมมองต่อคนตาม #585) แต่ส่ง `?role=` ไปหน้าผลลัพธ์ให้ชูมุมมองที่เลือกขึ้นก่อน. ป้ายบอก
              "อีกคนเป็นอะไรกับเรา" — ทิศทางอยู่ใน COLLEAGUE_ROLES (compatibility.ts). */}
          {config.maxCandidates > 1 && (
            <div data-testid="compat-role-picker" role="radiogroup" aria-label="ดูความเข้ากันในฐานะอะไร" className="flex w-full items-center gap-2">
              {COLLEAGUE_ROLES.map((r) => {
                const on = role === r.value
                return (
                  <button
                    key={r.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    data-testid={`compat-role-${r.value}`}
                    onClick={() => setRole(r.value)}
                    className={[
                      'min-w-0 flex-1 whitespace-nowrap rounded-full px-2 py-2 text-[13px] leading-5 transition-none',
                      on ? 'bg-v3-sapphire font-bold text-white' : 'bg-v3-ghost-white font-normal text-v3-text-body',
                    ].join(' ')}
                  >
                    {r.label}
                  </button>
                )
              })}
            </div>
          )}

          {/* row 2 — the person-2 picker → wrapped v1 modal; filled → name+picture now, dob enriches (skeleton) */}
          {config.maxCandidates <= 1 ? (
            <ProfileRow
              person={c.person2}
              loadingDob={c.loadingPerson2}
              // #266 — now really edits THIS friend. Slice 11: a friend in the app has no editable birth here.
              onEdit={c.person2?.inApp ? undefined : openEditFriend}
              onChangePerson={() => setSelectOpen(true)} // …and the old behaviour keeps its own, honest label
              onPick={() => setSelectOpen(true)}
              editBusy={editLoading}
              testId="compat-person2"
              emptyLabel={pickLabel}
            />
          ) : (
            /* #585 ก้อน 3 — the three co-worker slots. ALWAYS `maxCandidates` rows, filled first, so an
               empty form and a full one render through one code path (Figma draws three rows in both
               720:25502 and 720:27969).
               🔴 No `แก้ไข` on these rows, unlike row 1. Three of the four filled rows across the frames
               carry only the chevron; the fourth (720:28009, the node the ticket names "กดแก้ไขเปลี่ยนคนได้")
               carries only "แก้ไข" — and by that node's own name BOTH controls mean the same thing here:
               open the picker for this slot. One affordance is built, the label difference is raised on
               the ticket rather than guessed at. Editing a friend's DATA stays on the love row, where the
               ticket put it. */
            candidates.slots.map((slot) => (
              <ProfileRow
                key={slot.index}
                person={slot.person}
                loadingDob={slot.person ? candidates.isLoadingDetail(slot.person.id) : false}
                onChangePerson={() => setSlotOpen(slot.index)}
                onPick={() => setSlotOpen(slot.index)}
                testId={`compat-candidate-${slot.index}`}
                emptyLabel={pickLabel}
              />
            ))
          )}

          {/* #266 — could not read the friend's current data. Said out loud instead of opening an empty
              form: an empty form looks like the friend HAS no data, and saving it would erase what is
              there. Red + alert per the tone rule from #263 — this one really is broken. */}
          {editLoadFailed && (
            <p role="alert" data-testid="compat-edit-load-error" className="text-center text-[14px] font-medium text-v3-error">
              <span className="block font-bold">เปิดข้อมูลเพื่อนไม่ได้</span>
              <span className="block font-normal">ยังไม่ได้แก้อะไร ลองกดแก้ไขอีกครั้ง</span>
            </p>
          )}

          {/* button — gray until BOTH people (done-cond #5). Fires the (side-effecting) calc ONCE (guarded by
              firingRef), then the whole form swaps to the loader. 2F/D31: the button no longer carries a
              loading state — the wait lives on the full-screen loader, never on this label. */}
          {/* 🔴 mojisejr/mootech-fe#545 — THE COUNTDOWN IS SUPPRESSED ONCE THE ALLOWANCE IS GONE. The two
              used to render together: the label said "รออีก 56 วินาที" directly above a message saying the
              month's allowance was finished. One told you to wait, the other told you waiting was
              pointless, in the same frame.
              The countdown means "you may fire again in N seconds", which is only true when there is
              something left to fire.
              ⚠️ ONLY THE LABEL CHANGES. The button stays disabled by `cooldown.active` exactly as before —
              the rate limit is real and #265's reason for it does not go away (its mutant U3 still
              reddens). And the button is NOT additionally disabled on `quotaSpent`: that value comes from a
              client indicator, and the server is the gate. Locking the control on a stale read would deny
              a calculation someone is entitled to, which is worse than a press that gets an honest refusal.
              The reason lives in #263's message immediately below, so a neutral label here is not the
              silent grey button #263 removed. */}
          {/* #265 — during the cooldown the button carries its OWN reason and its own remaining time.
              A greyed-out control that will not say why is the same defect #263 removed one line below
              it: the screen knows something the person does not. Putting the countdown IN the label
              costs no layout, so it cannot fight the #264 indicator or the #263 message for the space
              under this button — both of those keep saying their own thing at the same time. */}
          <button
            type="button"
            data-testid="compat-view-result"
            disabled={!canProceed || cooldown.active}
            aria-disabled={!canProceed || cooldown.active}
            onClick={config.maxCandidates > 1 ? onCompareColleagues : onViewResult}
            className={[
              'w-full rounded-[100px] py-3.5 text-center text-[16px] font-bold uppercase leading-6 transition-colors',
              canProceed && !cooldown.active ? 'bg-[#1455A4] text-[#E1FF00]' : 'cursor-not-allowed bg-[#DDDDDD]',
              // The label only became load-bearing during the cooldown — it is the "why" and the "how much
              // longer". White on the #DDDDDD disabled fill measures ~1.4:1, so it was decoration you could
              // squint at; as information it has to be readable. v3-text-body on that fill is ~6.3:1.
              // (The other disabled state, "no friend chosen yet", keeps the old white — its label carries
              // nothing the user needs to read. That low contrast predates this ticket; reported, not
              // changed here, because it is a different reason for a different screen state.)
              cooldown.active ? 'text-v3-text-body' : !canProceed ? 'text-white' : '',
            ].join(' ')}
          >
            {cooldown.active && !quotaSpent ? `รออีก ${cooldown.secondsLeft} วินาที` : 'ดูผลลัพธ์เลย'}
          </button>

          {/* #264 — how many calculations are left, right where the decision is made (this is a fact about
              what THAT button does; the header is identity/nav and the person rows are about WHO).
              Hidden once the quota-exhausted message is up: "เหลือ 0 ครั้ง" directly above "ใช้สิทธิ์ครบแล้ว"
              is the same sentence twice. Every other cause keeps it — a 5xx says nothing about the count. */}
          {calcError === 'quota' ? null : <QuotaLine quota={quota.matching} label={(n) => `เหลือ ${n} ครั้ง`} testId="compat-quota-matching" />}

          {/* calc error → stay on this screen (done-cond: no navigate to a blank result), surface honestly.
              #263: one message per cause. The testid stays the same so goo's/ตู๋'s existing anchors keep
              pointing here; what changed is that the TEXT now differs per cause. */}
          {calcError ? (
            <p
              role={CALC_ERROR_COPY[calcError].tone === 'blocked' ? 'status' : 'alert'}
              data-testid="compat-result-error"
              className={[
                'text-center text-[14px] font-medium',
                CALC_ERROR_COPY[calcError].tone === 'blocked' ? 'text-v3-navy' : 'text-v3-error',
              ].join(' ')}
            >
              {/* line 1 (bold) = WHAT happened · line 2 (normal) = what to do about it.
                  #557: the quota case reads its second line from the wire (the day the allowance is back);
                  every other case is a constant, because none of them is about time. */}
              {(calcError === 'quota'
                ? compatQuotaBlockedLines(quota.matching.state === 'known' ? quota.matching.resetAt : undefined)
                : CALC_ERROR_COPY[calcError].lines
              ).map((line, i) => (
                <span key={line} className={i === 0 ? 'block font-bold' : 'block font-normal'}>{line}</span>
              ))}
            </p>
          ) : null}

          {/* quota หมด → ชวนสมัครสมาชิกเพื่อดูเพิ่ม (เจ้าของ 2026-09-15) */}
          {calcError === 'quota' ? (
            <Link href={SHOP_HREF} data-testid="compat-quota-upsell" className="grid h-12 w-full place-items-center rounded-full bg-v3-sapphire text-[15px] font-bold uppercase text-v3-lime">
              สมัครสมาชิก ดูดวงสมพงศ์เพิ่ม
            </Link>
          ) : null}

          {/* "ดูดวงสมพงศ์ล่าสุด" — 2G/D38: was a ComingSoon placeholder; now opens the history list. */}
          {/* Figma: 24px from the button to this link, and 24px from it to FOMO 06 */}
          <button type="button" onClick={() => router.push('/v2/service/compatibility/recent')} className="mt-3 text-[16px] font-normal leading-6 text-v3-cyan underline">
            ดูดวงสมพงศ์ล่าสุด
          </button>
          {/* slice 11 · FOMO 06 (under the latest-compat link, Figma) — invite-code friends who ran ดูดวงคู่รัก on this member, not run back yet. The tap
              fills the newest one in. Love screen only: the colleague lane stores no per-person pair. */}
          {config.kind === 'love' && lookBackLine(inApp?.ranWithMe) ? (
            <div className="mt-3 w-full">
            <FriendFomoRow
              testId="compat-lookback"
              busy={inAppBusy}
              faces={inApp!.ranWithMe}
              onClick={() => { void pickInApp(inApp!.ranWithMe[0].pairId, c.selectFriend) }}
            >
              {lookBackLine(inApp?.ranWithMe)}
            </FriendFomoRow>
            </div>
          ) : null}
          {config.kind === 'love' && inAppError && !selectOpen ? (
            <p data-testid="compat-lookback-error" className="text-[13px] font-medium text-[#C2410C]">{inAppError}</p>
          ) : null}
        </div>
      </div>

      <Menubar />

      {logoutOpen && <LogoutModal onClose={() => setLogoutOpen(false)} onConfirm={logout} />}
      {selectOpen && (
        <CompatSelectFriendModal
          title={pickLabel}
          onClose={() => setSelectOpen(false)}
          onSelect={(input) => { c.selectFriend(input); setSelectOpen(false) }}
          onAddNew={() => { setSelectOpen(false); setAddOpen(true) }}
          inApp={inApp?.friends}
          inAppError={inAppError}
          onPickInApp={(pairId) => { void pickInApp(pairId, c.selectFriend).then((ok) => { if (ok) setSelectOpen(false) }) }}
          // #264 — the friend allowance, shown where the decision to spend one is made. Both indicators
          // read the SAME single fetch; two independent reads could disagree on screen at the same moment.
          friendQuota={quota.friend}
        />
      )}
      {/* #585 ก้อน 3 — the SAME picker, opened by one of the three slots and handing the friend back to
          that slot. Figma 720:25549 draws this list as an accordion INSIDE the form rather than a modal;
          the chrome is deliberately still the v1 modal in this commit so the slots and the picker are two
          reviewable changes instead of one. Named on the ticket, not left to be discovered.
          🔴 Picking someone who already holds another slot MOVES them (setCandidateAt), it does not
          duplicate them — nothing in 720:25549 marks a person as already chosen, so the screen cannot rely
          on the user seeing it. */}
      {slotOpen !== null && (
        <CompatSelectFriendModal
          title={pickLabel}
          onClose={() => setSlotOpen(null)}
          onSelect={(input) => { candidates.pickAt(slotOpen, input); setSlotOpen(null) }}
          onAddNew={() => { setSlotOpen(null); setAddOpen(true) }}
          inApp={inApp?.friends}
          inAppError={inAppError}
          onPickInApp={(pairId) => { const slot = slotOpen; void pickInApp(pairId, (input) => candidates.pickAt(slot, input)).then((ok) => { if (ok) setSlotOpen(null) }) }}
          // #264 — the friend allowance, shown where the decision to spend one is made. Both indicators
          // read the SAME single fetch; two independent reads could disagree on screen at the same moment.
          friendQuota={quota.friend}
        />
      )}
      {/* #266 — same sheet, edit mode: identical fields, so a second screen would only be a copy of the
          date/gender/time controls waiting to drift out of step with this one. */}
      {editForm && c.person2 && (
        <AddFriendSheet
          onClose={() => setEditForm(null)}
          edit={{
            initial: editForm,
            onSave: async (form) => {
              const res = await c.updateFriendProfile(c.person2!.id, form)
              if (res.ok) {
                // Re-read the friend so the ROW stops showing the old birthdate. The calculation itself
                // would already be right (BE reads the friend fresh by id) — which is exactly why this
                // matters: without it the screen would state one birthdate and the result would be
                // computed from another, and only the screen is visible.
                c.selectFriend({ id: c.person2!.id, name: form.name, surname: form.surname })
                setEditForm(null)
              }
              return res
            },
            onDelete: async () => {
              const res = await c.deleteFriend(c.person2!.id)
              if (res.ok) setEditForm(null) // deleteFriend เคลียร์ person2 ให้แล้ว
              return res
            },
          }}
        />
      )}

      {addOpen && (
        <AddFriendSheet
          title={pickLabel}
          onClose={() => setAddOpen(false)}
          onCreate={async (form) => {
            const res = await c.createFriend(form)
            // #264 — this is the one change that spends quota WITHOUT leaving the screen, so mount-time
            // loading cannot cover it: refetch or the next open shows a count that is one too generous.
            if (res.ok || res.reason === 'quota') quota.refetch()
            // #585 ก้อน 3 — a friend created from the THREE-SLOT screen has to land in a slot. createFriend
            // makes them `person2` (useCompatibility), and this screen does not render person2 at all when
            // maxCandidates > 1 ⇒ without this the sheet would close on success and the new friend would be
            // nowhere on screen: worse than the bug #570 fixed, because there the row was at least there.
            // The SAME pure mapper the hook uses builds the input, so the two paths cannot describe the new
            // friend differently. append() is a no-op when all three slots are taken, which is the honest
            // outcome — the cap is the engine's.
            if (res.ok && config.maxCandidates > 1) {
              const input = createdFriendToSelectInput(res.friend as CreatedFriendRow, form.name)
              if (input) candidates.append(input)
            }
            // #570 — no c.selectFriend here ON PURPOSE. createFriend already made the new friend person2
            // (useCompatibility.ts, and `res.selected` reports it), so selecting again from this side would
            // be a second placement path racing the first. The sheet closes itself on res.ok and the row is
            // already filled by then.
            return res
          }}
        />
      )}
      {comingSoon && <ComingSoonSheet label={comingSoon} onClose={() => setComingSoon(null)} />}
    </div>
  )
}
