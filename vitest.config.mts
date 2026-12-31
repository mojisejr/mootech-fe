import { defineConfig } from 'vitest/config'
import { transform } from 'esbuild'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.dirname(fileURLToPath(import.meta.url))

// vitest as the repo's real test framework (issue #210). Scoped deliberately narrow:
//   • environment jsdom — needed for React hooks (@testing-library/react renderHook).
//   • include lists ONLY the specs migrated to vitest. The rest of scripts/*.test.ts are plain
//     node:assert scripts (issue #210: don't move them — they migrate opportunistically). A directory
//     glob would wrongly try to run those as vitest suites, so new vitest specs are added to this list
//     one by one as they convert.
//
//     🔴 THIS LIST IS HAND-WRITTEN, SO IT DRIFTS. Two claims that used to live here were both stale by
//     2026-08-26 and cost real time: "71 files" (measured 75 at aa0174f) and "run under `tsx` in ci.yml"
//     (#321 archived ci.yml on 2026-08-18; the lane was rebuilt inside .githooks/pre-push by #334).
//     ⇒ do not write a COUNT or a RUNNER NAME in this comment again. scripts/vitest-include-drift.test.ts
//     now measures both from the tree on every `npm test`, which is the only version that cannot rot.
//
//     (A `.test.tsx` spec is invisible to the pre-push tsx lane by extension — it globs `*.test.ts` —
//      so an unregistered .test.tsx is run by nothing at all. That is assertion ① of #441's guard.)
//   • alias '@' → repo root, mirroring tsconfig.json paths ("@/*": ["./*"]).

// JSX (issue #215). tsconfig.json sets jsx: "preserve" because Next compiles JSX itself — and vite
// honours the file's tsconfig, so the first spec that RENDERS a component died with "content
// contains invalid JS syntax" pointing at a perfectly good <Component />. Neither `esbuild.jsx` nor
// `esbuild.tsconfigRaw` overrides it: the discovered tsconfig wins for .ts/.tsx.
// So the transform is done explicitly, `enforce: 'pre'` (before vite's own esbuild and before
// import-analysis). tsconfig.json is left alone — it belongs to the Next build and must keep
// preserve. The alternative was adding @vitejs/plugin-react as a devDependency for one config line;
// this keeps the dependency list unchanged. esbuild is vite's own transitive dep, and if it ever
// stopped resolving here the failure is LOUD (config fails to load) rather than a silently skipped
// transform — swap in the plugin at that point.
const jsxAutomatic = {
  name: 'first-run-jsx-automatic',
  enforce: 'pre' as const,
  async transform(code: string, id: string) {
    const file = id.split('?')[0]
    if (!file.endsWith('.tsx') || file.includes('node_modules')) return null
    const out = await transform(code, {
      loader: 'tsx',
      jsx: 'automatic',
      sourcefile: file,
      sourcemap: true,
      target: 'es2020',
    })
    return { code: out.code, map: out.map }
  },
}

export default defineConfig({
  plugins: [jsxAutomatic],
  test: {
    // #591 — 15s, not the 5s default. MEASURED, not guessed (2026-09-02).
    //
    // The suite is NOT slow: of 1,249 assertions exactly two run past 3s (17.9s and 9.1s — the git-sandbox
    // specs, which carry their own budgets) and the third-slowest is 1.6s. So the default 5s was never
    // being approached by ordinary tests.
    //
    // 🔴 WHAT ACTUALLY HAPPENS. On a BUSY machine, ordinary ~1s specs blow past 5s and die with
    // "Test timed out in 5000ms", and WHICH file dies moves between runs — which reads like "the suite is
    // flaky" and sends the next person hunting through their own diff. Measured on this box (8 logical
    // cores, 4 performance):
    //   quiet machine                 3 runs, 3 green
    //   two suites at once, 5s        2 runs, 2 red — both timeouts
    //   two suites at once, 15s       6 runs, 0 timeouts
    //
    // 15s tolerates a 9x slowdown of the slowest ordinary spec while still catching a genuinely hung test,
    // because nothing legitimate lives between 1.6s and 15s.
    //
    // ⚠️ THIS DOES NOT MAKE THE SUITE SAFE TO RUN UNDER LOAD. A second mechanism survives it: a spec that
    // depends on REAL elapsed time (the ComingSoon toast clears itself after 2,200ms — features/v2-shell/
    // components/ComingSoon.tsx:38,47,70) still loses its race when the box is busy. That one fails as an
    // ASSERTION, not a timeout, and is written up in mojisejr/mootech-fe#591. Do not run heavy jobs beside
    // the gate and then read its answer.
    testTimeout: 15000,
    environment: 'jsdom',
    setupFiles: ['scripts/vitest-setup-rtl.ts'],
    // ⚠️ UNION, never "pick a side". This list is a pass/fail condition: #214 and #218 each appended
    // one spec to the same line from the same base, so the fastest resolution (keep one branch's
    // line) SILENTLY DELETES the other spec — and ci.yml's tsx lane already skips both by name
    // ("vitest owns them"), so the dropped one would run in NEITHER lane and CI would stay green.
    // Same shape as the merge-conflict rule already written into design-verify.yml. Debt #212 is
    // that this list and ci.yml's skip list are two hand-synced copies of the same fact.
    include: [
      'scripts/do-cron-source.test.ts', // mumate-vercel-to-do-001 slice 2
      'scripts/do-ops-launch.test.ts', // mumate-vercel-to-do-001 slice 2
      'scripts/do-db-pool.test.ts', // mumate-vercel-to-do-001 slice 2
      'scripts/do-platform-seams.test.ts', // mumate-vercel-to-do-001 slice 2
      'scripts/do-bazi-client-identity.test.ts', // mumate-vercel-to-do-001 slice 2
      'scripts/engine-chart.test.ts', // mumate-be-retirement-001 slice 1 — engine glyphs → animal / stem element+power / element_cycle, result_code format
      'scripts/engine-chart-db.test.ts', // mumate-be-retirement-001 slice 1 — STEM_TABLE + element_cycle vocabulary against real Postgres (env-gated)
      'scripts/stalled-read-retry.test.ts', // a stalled pure read is tried once more; a write never is
      'scripts/birth-chart-save.test.ts', // mumate-be-retirement-001 slice 1 — register/edit-birth writer: columns, time '', session identity, minimal log_calculate
      'scripts/birth-chart-db.test.ts', // mumate-be-retirement-001 slice 1 — the writer's transaction against real Postgres (env-gated)
      'scripts/chart-routes.test.ts', // mumate-be-retirement-001 slice 1 — GET /api/chinese-horoscope from the engine, element finder without BE
      'scripts/chart-clients.test.tsx', // mumate-be-retirement-001 slice 1 — register form, edit-birth and home read/write through the new routes
      'scripts/measure-chart-drift.test.ts', // mumate-be-retirement-001 slice 1 DoD B2 — drift measurement classification, counts only
      'scripts/v1-retired-routes.test.ts', // mumate-be-retirement-001 slice 2a DoD V1 — every v1 page redirects to its v2 target (307, one middleware rule); every other page is kept on purpose
      'scripts/be-seam-closed.test.ts', // mumate-be-retirement-001 slice 2b DoD V2 — import graph from every page/API route that can still run: none reaches constants/api/endpoint.ts or a BE marker
      'scripts/register-login-fe.test.ts', // mumate-login-identity slice 1 — verified session → atomic FE-native identity route
      'scripts/register-login-fe-db.test.ts', // mumate-login-identity slice 1 — real-pg advisory-lock concurrency proof (env-gated)
      'scripts/link-state.test.ts', // mumate-login-identity slice 3 — signed state/PKCE/nonce binding for provider linking
      'scripts/link-providers.test.ts', // mumate-login-identity slice 3 — authorize URLs, LINE/Google flags, webview refusal
      'scripts/line-provider-no-discovery.test.ts', // mumate-vercel-to-do-001 slice 7 — LINE provider carries its endpoints: no discovery from access.line.me (DO egress drops), same client as discovery, iss still checked
      'scripts/og-asset-origin.test.ts', // mumate-vercel-to-do-001 slice 7 — share image fetches its own files over http loopback, not https://0.0.0.0 (container behind Caddy)
      'scripts/webp-siblings.test.ts', // mumate-image-weight-001 slice 1 — every public/images PNG/JPEG has a .webp twin; the next.config rewrite covers exactly those extensions
      'scripts/link-start-route.test.ts', // mumate-login-identity slice 3 — link start route: strict identity, cookie+redirect in one response
      'scripts/link-account.test.ts', // mumate-login-identity slice 3 — the three identity-contract cases and the last-method unlink rule
      'scripts/link-verify.test.ts', // mumate-login-identity slice 3 — code exchange and id_token claim checks
      'scripts/merge-survivor.test.ts', // mumate-login-identity slice 4 — who survives a merge, and every case the flow must refuse
      'scripts/merge-identity.test.ts', // mumate-login-identity slice 4 — the merge itself over a fake transaction: one row, the right direction, nothing on a refusal
      'scripts/merge-ticket.test.ts', // mumate-login-identity slice 4 — the signed offer that carries the proof across the member's confirmation
      'scripts/merge-routes.test.ts', // mumate-login-identity slice 4 — preview and confirm: the body is never the proof, and an offer is spent once
      'scripts/merge-offer-screen.test.tsx', // mumate-login-identity slice 4 — the two-press confirmation and the copy that states the cost
      'scripts/merge-identity-db.test.ts', // mumate-login-identity slice 4 — the merge against real Postgres; skipped unless TEST_DATABASE_URL is set
      'scripts/merge-standing-in-transaction.test.ts', // mumate-login-identity slice 4 phase 8b-fix — a pool of ONE connection: the standing read must not ask for a second
      'scripts/link-verify-default.test.ts', // mumate-login-identity slice 3 — the REAL verifier: LINE HS256 vs Google RS256, key/alg pairing
      'scripts/link-callback-route.test.ts', // mumate-login-identity slice 3 — callback: state before anything, cookie cleared on every exit
      'scripts/link-connections-route.test.ts', // mumate-login-identity slice 3 — connections read, unlink route, last-method refusal
      'scripts/connected-screen.test.tsx', // mumate-login-identity slice 3 — the screen renders real link state, not session guesswork
      'scripts/ask-before-create.test.ts', // mumate-login-identity slice 5 — the switch, the ask/known verdict, the remembered choice, fail-open status read
      'scripts/identity-status-route.test.ts', // mumate-login-identity slice 5 — strict resolution, switch off never asks, no user_id disclosed
      'scripts/self-heal-ask.test.ts', // mumate-login-identity slice 5 — the only creating path asks first; every failure falls back to today
      'scripts/identity-choice-screen.test.tsx', // mumate-login-identity slice 5 — /v2/welcome-back: yes proves with the other provider, no dead end
      'scripts/identity-yes-seam.test.tsx', // mumate-login-identity slice 5, owner decision 23 — the owner's walk as a test: real screens, cookie jar, /api/profile's real rule
      'scripts/held-identity.test.ts', // mumate-login-identity slice 5, owner decision 23 — the held identity, hold (unowned only) and attach (strict, spent once)
      'scripts/link-account-db.test.ts', // mumate-login-identity slice 3 — real-pg: unique-violation recovery against a real index (env-gated)
      'scripts/provider-identity-migration-db.test.ts', // mumate-login-identity slice 2 — real-pg proof of migration 0034 on a synthetic seed (env-gated)
      'scripts/v2-login-providers-retry.test.ts', // 2026-09-20 — signIn() providers-fetch retry (LINE cold-start "undefined" error fix)
      'scripts/oauth-redirect.test.ts', // 2026-09-20 — startOAuthRedirect: form POST เลี่ยง getProviders (LINE signup ยังพังหลัง #723)
      'scripts/login-loop-s7b.test.ts', // slice 7b 2026-10-01 — OAuth error ต้องไม่เงียบบน /v2/login + ปุ่มไม่ยิง OAuth ซ้ำเอง (state mismatch)
      'scripts/in-app-s7c.test.ts', // slice 7c 2026-10-02 — พาออกจาก in-app browser (LINE/FB/IG) ก่อน OAuth + ?ref ตามไป + liff.state โดยไม่ boot SDK
      'scripts/login-escape-page.test.tsx', // slice 7c 2026-10-02 — /v2/login ใน Facebook/IG: หน้าเปิดในเบราว์เซอร์จริง, ?ref ตามไป, ไม่ขังผู้ใช้
      'scripts/liff-carry-s7g.test.ts', // slice 7g 2026-10-02 — ใบส่งต่อ: คนที่สมัครผ่าน LIFF ได้บัญชีเดิมกลับเมื่อล็อกอิน LINE ช่อง Login
      'scripts/self-heal-liff-carry.test.ts', // slice 7g 2026-10-02 — จบ session ยุค LIFF แม้มี MEMBER_ID, ขอใบส่งต่อก่อน signOut
      'scripts/member-seal.test.ts', // hardening slice 1 2026-10-02 — ตราสมาชิก: cookie httpOnly เซ็น HMAC ที่ fallback #391 ต้องเห็นก่อนเชื่อ cookie-mumate-id
      'scripts/member-check.test.ts', // hardening slice 1 2026-10-02 — ไม่มี session + cookie-mumate-id ที่ไม่มีตรา → ล้าง cookie ให้ล็อกอินใหม่ครั้งเดียว ไม่ค้างหน้า error
      'scripts/member-routes-identity.test.ts', // hardening slice 1 2026-10-02 — ทุก route ที่เคยอ่าน cookie-mumate-id ตรง ๆ: id ของคนอื่นต้องไม่หลุดออกจาก handler
      'scripts/member-routes-userid.test.ts', // hardening slice 1 2026-10-02 — /api/user + เพื่อน: ให้เฉพาะของผู้เรียก, route v1 → 410, home-fortune ไม่เชื่อ anonId จาก body
      'scripts/bazi-fetch-secret.test.ts', // hardening slice 1 2026-10-02 — ทุกการเรียก bazi จาก FE แนบ x-mumate-client-secret ผ่าน baziFetch
      'scripts/chat-bazi-member-header.test.ts', // mumate-bdash-v2-001 slice 1 2026-10-21 — แชตบอก bazi ว่าเป็นสมาชิกคนไหน (bdash นับคน) และไม่เคยเป็น id ของคนอื่น
      'scripts/chat-bazi-charge-only-answer.test.ts', // mumate-chat-failed-answer-001 slice 1 2026-11-18 — หักชี่เฉพาะเมื่อได้คำตอบจริง (ไม่หักเมื่อ bazi ส่งเฟรมตอบไม่สำเร็จ)
      'scripts/chat-failed-reply-history.test.ts', // mumate-chat-failed-answer-001 slice 3 2026-11-18 — ข้อความที่ไม่ใช่คำตอบไม่ถูกเก็บในประวัติและไม่ถูกส่งกลับเป็นบริบท
      'scripts/settings-support-id.test.tsx', // hardening slice 1 2026-10-02 — ID สมาชิก ในหน้าตั้งค่า: user_id จาก server + ปุ่มคัดลอก (มี fallback ใน LINE)
      'scripts/promo-popup-members-only.test.tsx', // mumate-promo-popup-auth-001 slice 1 — ป็อปอัปเช็กอิน: เฉพาะสมาชิกที่ล็อกอินแล้ว + ยังไม่เช็กอินวันนี้
      'scripts/maintenance-notice.test.tsx', // mumate-maintenance-notice-001 slice 1 — ประกาศปิดปรับปรุงแทนป็อปอัปเช็กอินจนถึง 2026-10-09 04:00
      'scripts/chat-visible-area.test.tsx', // mumate-chat-keyboard-ios-001 slice 1 — แชท v2 ตรึงกับพื้นที่ที่มองเห็นตอนคีย์บอร์ดเปิด (iOS pan + zoom ขนาดตัวอักษร), ช่องพิมพ์ 16px
      'scripts/chat-answer-card.test.tsx', // CIEL mumate-home-v3-001 slice 22 — ถามซินแส answer card (design D): markdown parsed safely, mascot default
      'scripts/chat-reminder-avatar-upload.test.ts', // CIEL mumate-home-v3-001 slices 23-24 — 🔔 reminder rule (not สี/เลขมงคล), profile photo always re-encoded to JPEG
      'scripts/liff-detect.test.ts', // 2026-09-20 — isLineInAppBrowser (UA) → โชว์ปุ่ม "เปิดในเบราว์เซอร์" ติดตั้ง PWA/notification
      'scripts/ops-delete-user.test.ts', // 2026-09-20 — /ops ลบบัญชี (deleteUserIdentity scoped + best-effort)
      'scripts/launch-env-propagation.test.ts', // 2026-09-20 — goLive() waits for env propagation before redeploy (live race fix)
      'scripts/v2-entitlement.test.ts', // #358 — teeth on the v2 entitlement table (count vs span shapes)
      'scripts/card-form.test.tsx', // #491 — teeth on 'a buyer cannot type nonsense into the card fields'
      'scripts/omise-dynamic-webhook.test.ts', // #374 — teeth on 'every v2 charge carries its own webhook endpoint'
      'scripts/public-env-inlinable.test.ts', // #432 — a NEXT_PUBLIC_ read through an alias ships as undefined
      'scripts/evidence-dir.test.tsx', // #417 — teeth on the ONE function that decides where harness output lands (.tsx: vitest-only, no #212 sync)
      'scripts/logout-clears-caches.test.ts',
      'scripts/v2-tier.test.ts', // #214 — must survive this merge
      'scripts/first-run-screens.test.tsx', // #218
      'scripts/first-run-feedback.test.tsx', // #240 — save feedback + element dead-end (.tsx, vitest)
      'scripts/first-run-reset.test.tsx', // #249 — TEMPORARY, removed together with the route by #248
      'scripts/first-run-reset-ui.test.tsx', // #249 — TEMPORARY, the UI half; removed by #248 too
      'scripts/first-run-source-hook.test.tsx', // #244 — teeth on the hook that DECIDES the status
      'scripts/preview-gate.test.tsx', // #220 — .tsx so ci.yml's `*.test.ts` tsx lane never sees it (no skip-list edit, no #212 sync)
      'scripts/tier-prod-pages.test.tsx', // #225 — page-wiring teeth; .tsx (same reason: invisible to ci.yml tsx lane)
      'scripts/consent-header.test.tsx', // be-retirement 1d — /api/v2/onboarding writes consent locally, in production too, never via the BE (was: #16 x-consent-secret); .tsx
      'scripts/v2-auth-gate-escape.test.tsx', // #246 — identity-limbo escape hatch; .tsx (vitest-only, no #212 sync)
      'scripts/member-with-friend-limit.test.tsx', // #262 — real free friend limit 1→20; .tsx (invisible to ci.yml tsx lane)
      'scripts/user-friend-limit.test.tsx', // #262 r2 — /api/user limit_friend (FE-button read-path); .tsx (ตู๋ req-changes)
      'scripts/call-api-with-status.test.tsx', // #263 — status-aware fetch path + callApi-unchanged guard; .tsx
      'scripts/compat-calc-error-reasons.test.tsx', // #263 — calculateCompatibility failure-reason classification; .tsx
      'scripts/compat-error-copy-ui.test.tsx', // #263 — the UI half: four causes → four different sentences; .tsx
      'scripts/colleague-slots-ui.test.tsx', // #585 ก้อน 3 — the three co-worker slots, through the real screen
      'scripts/work-result-ui.test.tsx', // #585 ก้อน 5 — colleague result: one order, two failure sentences
      'scripts/work-compare-copy.test.tsx', // #585 ก้อน 4 — five causes must read as five sentences; .tsx
      'scripts/compat-result-photos.test.tsx', // #554 — WIRING: the result hook puts the route's account photos on persons; .tsx
      'scripts/compat-role-picker.test.tsx', // สไลด์ 9 (2026-09-07) — role chips on the colleague screen + chosen-role-first on the work result; .tsx
      'scripts/chart-table-card.test.tsx', // Figma 720:32490 ตารางดวงจีน — 5 pillars coloured by element, luck tables, legend; .tsx
      'scripts/quota-route.test.tsx', // #264 — /api/quota both-quota remaining + wiring; .tsx
      'scripts/quota-indicator-ui.test.tsx', // #264 — the UI half: what is shown when there IS no number; .tsx
      'scripts/calc-cooldown.test.tsx', // #265 — cooldown state machine; every guarantee lives in THIS lane; .tsx
      'scripts/edit-friend-ui.test.tsx', // #266 — edit-friend UI; refuses to open a blank form; .tsx
      'scripts/day-detail-info-and-count.test.tsx', // #565 — ⓘ panel is a real control + the heading counts the rows it renders; .tsx
      'scripts/special-day-blessing.test.tsx', // ซินแสนุ้ย — กดวันความรัก/ลาภสวรรค์ → คำอธิษฐาน + สถานที่ + ทิศ; .tsx
      'scripts/gate-element-and-search.test.tsx', // 2026-09-12 — สีตามธาตุของทิศ + ความเข้มเมื่อพลังตรงกัน + ช่องค้นหาประตู; .tsx
      'scripts/add-friend-copy.test.tsx', // #277 — ทุกคำในชีทเพิ่มเพื่อนบอกว่าเป็นข้อมูลของเพื่อน + ข้อความล้มที่ถูกอยู่แล้วต้องไม่โดนลบ
      'scripts/pwa-capability.test.tsx', // #285 — PWA capability tri-state (unknown≠false); .tsx (vitest-only)
      'scripts/reminder-logic.test.tsx', // #287 — reminder time/plan/adapter/identity (pure); .tsx
      'scripts/reminders-client.test.tsx', // #287 — transport mapping + useReminders + past-guard; .tsx
      'scripts/reminders-auth-gates.test.tsx', // #287 — SERVER gate teeth: identity/membership/scope (ตู๋ #291 B1); .tsx
      'scripts/notify-state-ui.test.tsx', // #286 — 6 สถานะแจ้งเตือน + negative control ของเคส unknown; .tsx
      'scripts/push-subscribe-wire.test.tsx', // #298 — subscription→POST/DELETE transport + tick-mirrors-server orchestration; .tsx
      'scripts/yam-times-tier-gate.test.tsx', // #316 — ปุ่มเพิ่มปฏิทินรายยามเป็นของสมาชิก + remindersLocked fail-closed; .tsx
      'scripts/push-payload.test.ts', // #288 — notification payload carries ชื่อยาม+เวลา + deep-link
      'scripts/push-authorize.test.ts', // #288 — cron secret gate, fail-closed (truly-absent probe)
      'scripts/push-send.test.ts', // #288 — web-push wrapper: 404/410→gone vs 429/5xx→transient + arg-mapping
      'scripts/push-run.test.ts', // #288 — orchestrator: dedup / 15m ceiling / gone-delete / transient-keep
      'scripts/push-concurrency.test.ts', // #288 — REAL pg: FOR UPDATE SKIP LOCKED, two claimers at once (gated by TEST_DATABASE_URL)
      'scripts/pre-push-lane2.test.ts', // #334 — ฟันของ tsx lane เอง: ต้องอยู่ที่นี่ ไม่ใช่ในเลนที่มันเฝ้า (ตู๋ M1)
      'scripts/guard-test-env-isolation.test.ts', // #337 — sandbox spec ต้องไม่เขียนลง repo จริงตอนรันใต้ hook
      'scripts/coming-soon-toast.test.tsx', // #323 — อายุของ toast เป็นของ store โมดูล ไม่ใช่ของปุ่ม; .tsx
      'scripts/day-cta-tier-gate.test.tsx', // #326 — CTA แถบล่างเป็นสถานะล็อกสำหรับ free + ฟันชั้นผู้เรียก; .tsx
      'scripts/save-sheet-state.test.tsx', // #342 — ชีทอ่าน draft.state: กำลังบันทึก/ล้ม; .tsx
      'scripts/notifications-figma-parity.test.tsx', // Figma 636:10221 — หน้าแจ้งเตือนทั้งหมด: header/status/push/event copy; .tsx
      'scripts/reminder-cta.test.tsx', // #341 — ยาม 3 สถานะ + ปุ่มแถบล่าง 7 สถานะ (pure) + open preselect/addedYamIdsFor; .tsx
      'scripts/resolve-user.test.tsx', // #353 — teeth for lib/v2/resolve-user.ts (identity home) + first-run-reset parity
      'scripts/member-subscription.test.ts', // #354 — pure: deterministic row-select + v2→legacy→free fallback
      'scripts/member-subscription-db.test.ts', // #354 — real pg (skipIf !TEST_DATABASE_URL): migration/parity/determinism/fallback
      'scripts/payment-catalog.test.ts', // #355 — pure: server pricing (satang/VAT-backward) + tier allow-list fail-loud
      'scripts/payment-provision.test.ts', // #355 — pure: expire date math + shadow GREATEST merge (days never burn)
      'scripts/payment-purchase-gate.test.ts', // #456 — pure: ซื้อซ้ำ/อัปเกรด — เมทริกซ์ 5 แถว + วันที่เหลือตามไปด้วย
      'scripts/purchase-gate-db.test.ts', // #466 — real pg (skipIf !TEST_DATABASE_URL): ด่านอ่านฐานข้อมูลแล้วเห็นว่าเป็นสมาชิกจริงไหม
      'scripts/pay-destination.test.ts', // #466 รอบ 2 — pure: หน้าชำระเงินไปไหนต่อ และ 'ถามเมื่อไหร่' คือกติกา
      'scripts/checkout-page-holds-no-decisions.test.ts', // #466 รอบ 2 — call-site: หน้าเพจต้องไม่ถือคำตัดสินเอง
      'scripts/checkout-pay-mount.test.tsx', // #466 รอบ 3 — mount จริง: กดปุ่มจ่ายแล้วไปไหน (ตรวจพฤติกรรม ไม่ใช่คำศัพท์)
      'scripts/payment-webhook-verify.test.ts', // #355 — pure: Omise HMAC verify, fail-closed (main-lane money gate)
      'scripts/payment-refund-event.test.ts', // #484 slice 6 — pure: a refund event carries its charge id on data.charge
      'scripts/account-screen-mount.test.tsx', // #365 — จอประกอบจริง: ประวัติล้มแล้วต้องไม่พูดว่า 'ยังไม่มีรายการ' (ตู๋ R1/R2)
      'scripts/destiny-screen-mount.test.tsx', // ดวงฉัน — mount จอ /v2/destiny ตรวจ element ครบตาม duang-chan-spec
      'scripts/account-screen.test.tsx', // #365 — จอสิทธิ์ของฉัน: ป้ายพาไป · planFor · ตัวกรอง APPROVED · วันที่ พ.ศ.
      'scripts/vip-gate.test.tsx', // VipGate — template ล็อกฟีเจอร์ 🔒 3 สถานะ (paid/free/undetermined) ตามมีตติ้งทีม
      'scripts/delete-account-screen.test.tsx', // ลบบัญชี — ปุ่มกันตัวเอง + 501 โชว์ตรงไปตรงมา (ขาหลังยังไม่มี)
      'scripts/use-now-minute.test.ts', // #586 — นาฬิกาจอปฏิทินเดินต่อ ไม่ค้างจาก render เดียว
      'scripts/calendar-cards-mascot.test.tsx', // #555/#535 — การ์ดปฏิทิน×มาสคอต ไม่ครอบภาพ ไม่ทับข้อความ
      'scripts/calendar-day-tap-scroll.test.tsx', // #567 — จิ้มวันแล้วสไลด์ไปการ์ดข้อมูล
      'scripts/mate-ai-button-label.test.tsx', // #568 — ปุ่มเสี่ยวมู่ (ชื่อจอ+aria) identifier คงเดิม
      'scripts/register-referral.test.tsx', // team.mp4 — ช่องโค้ดผู้แนะนำบนหน้าสมัคร + ยิงหลังบันทึก
      'scripts/self-heal-retry.test.ts', // login ไม่สำเร็จจาก Render cold start — self-heal retry + timeout ไม่ signOut
      'scripts/display-name.test.tsx', // @name — ชื่อซ้ำหยุดก่อนบันทึก + จอพลังชี่โชว์จางๆ
      'scripts/settings-page.test.tsx', // หน้าตั้งค่า — แถวครบ + logout ยืนยันก่อน
      'scripts/vitest-include-drift.test.ts',
      'scripts/calendar-refusal-reaches-screen.test.tsx',
      'scripts/calendar-month-span-unconditional.test.tsx', // #358 Phase 4 — the span gate has no flag in front of it
      'scripts/calendar-refusal-on-screen.test.tsx', // #529 #530 — the SCREEN half: the two refusals a person actually reads
    'scripts/payment-charge-route.test.ts', // #355 — route: session gate + client-ignored + fail-loud-before-charge
      'scripts/select-gateway.test.ts', // Beam lane slice 1 — PAYMENT_GATEWAY unset = Omise byte for byte; unknown name fails loud; beam not installed yet
      'scripts/webhook-beam-gate.test.ts', // Beam lane slice 1 — /api/v2/payment/webhook-beam passes guardV2 AND the maintenance allow-list (exact match)
      'scripts/reconcile-gateway-routing.test.ts', // Beam lane slice 1 — reconciler asks the provider on the row (0027); a provider it cannot ask = unreachable
      'scripts/webhook-beam-route.test.ts', // Beam lane — the Beam webhook route: 401/400/200 + dispatch, fail-closed on a missing key
      'scripts/beam-webhook-verify.test.ts', // Beam lane slice 2 — Beam's PUBLISHED signature vector verifies; tamper/re-serialise/other key/missing → false
      'scripts/beam-event-parse.test.ts', // Beam lane slice 2 — Beam events → ChargeEvent; body status decides, refund.failed never revokes
      'scripts/beam-gateway.test.ts', // Beam lane slice 2 — PromptPay create request/response mapping, retrieve mapping, fail-loud config, no card yet
      'scripts/beam-webhook-db.test.ts', // Beam lane slice 2 — real pg (skipIf !TEST_DATABASE_URL): Beam door → settle/revoke; reconciler asks Beam; duplicates, out-of-order, late success
      'scripts/terminal-failure-agreement.test.ts', // #437 — isRefusedCharge (สร้าง charge) กับ isTerminalFailure (webhook) ต้องตอบเหมือนกัน
      'scripts/result-declined-rule.test.ts', // #438 — จอต้องพูดคำว่าธนาคารปฏิเสธได้ + ปุ่มต้องไม่พาไปหน้าตาย
      'scripts/qr-expiry-reaches-row.test.ts', // #455 slice 1 — วันหมดอายุเดินทางจาก Omise ถึงแถวถึงจอ
      'scripts/qr-expired-screen.test.ts', // #455 slice 2 — จอพูดเรื่องหมดอายุจากคำตอบ server ไม่ใช่นาฬิกาตัวเอง
      'scripts/qr-expiry-row-db.test.ts', // #455 slice 1 — real pg: คอลัมน์ใหม่เขียนลงได้ อ่านกลับได้ แถวเก่าเป็น null
      'scripts/promptpay-qr-expiry.test.ts', // #463 — QR มีอายุ 5 นาที ที่ Omise ไม่ใช่ค่าตั้งต้น 24 ชม.
      'scripts/rtl-cleanup-contract.test.tsx', // #451 ตัว A — ฟันของ setupFiles: ถอดบรรทัดนั้นออกแล้วต้องแดง
      'scripts/return-uri-3ds.test.ts', // #439 — return_uri ต่อ charge + เลนบัตรกับพร้อมเพย์ต้องไม่ขยับหากัน
      'scripts/reversal-revoke-db.test.ts', // #484 — real pg: เงินตีกลับแล้วสิทธิ์ต้องหลุด และเลน v1 ต้องไม่ถูกเดาทับ
      'scripts/payment-webhook-db.test.ts', // #355 — real pg (skipIf !TEST_DATABASE_URL): webhook→settle→provision, idempotent+concurrent
      'scripts/reconcile-cron-db.test.ts', // #360 — real pg: reconciler cron (parallel runs · secret gate · boundary)
      'scripts/discount-rules.test.ts', // #361 — pure: discount math (floor/cap/clamp/VAT/no-100%) + code applicability
      'scripts/discount-concurrency-db.test.ts', // #361 — real pg (skipIf !TEST_DATABASE_URL): quota gate under parallel load + release
      'scripts/discount-preview-db.test.ts', // #361 real pg: preview-charge quote contract + legacy-code answers
      'scripts/ops-packages.test.ts', // #377 — pure: what /ops may change (price + on-sale only)
      'scripts/ops-validators.test.ts', // /ops admin — pure validators (tier / QI / birth)
      'scripts/package-tier-db.test.ts', // #377 — real pg (skipIf !TEST_DATABASE_URL): tier/NOT NULL trap + ops-edit→sale-lane loop
      'scripts/shop-package-mapping.test.ts', // #359 — shop plan→package_code mapping + catalog agreement
      'scripts/shop-card-verdict.test.ts', // #457 — การ์ดแต่ละใบพูดกับผู้ใช้แต่ละสถานะให้ถูก (ฟังก์ชันบริสุทธิ์)
      'scripts/shop-screen-mount.test.tsx', // #457 — จอขายจริงพูดตามคำตัดสินนั้น (assert สตริงที่ render)
      'scripts/upgrade-cta-destinations.test.tsx', // #359 — ทั้ง 4 CTA ชี้มา /v2/shop · ของที่เหลือห้ามชี้มา
      'scripts/onboarding-identity.test.tsx', // #252 — consent identity is server-derived; the body's user_id is inert
      'scripts/save-onboarding-client.test.tsx', // #252 — the client sends the goal and no identity, ever
      'scripts/calendar-month-identity.test.tsx', // #391 — the paid-month gate judges the SESSION (runs with the gate CLOSED)
      'scripts/day-detail-paywall.test.tsx', // #226 — paid sections cut server-side (allow-list) + the cached path
      'scripts/calendar-month-gate-closed.test.tsx', // #293 — the REAL gate constant (never mocked): free refused with 0 upstream calls
      'scripts/calendar-gates-one-source.test.tsx', // #358 Phase 2 — the month gate and the day gate answer the same for every store state
      'scripts/calendar-span-gate.test.tsx', // #358 Phase 3 — how far each level may scroll, enforced at BOTH routes
      'scripts/clock-bkk.test.ts', // #358 Phase 3 — the Bangkok month every span is measured from (ตู๋ B2)
      'scripts/home-profile.test.ts', // #383 — MIGRATED off the dead tsx lane (#367)
      'scripts/user-membership-route.test.ts', // #383 — /api/user gains `membership`
      'scripts/user-membership-db.test.ts', // #383 — real pg (skipIf !TEST_DATABASE_URL)
      'scripts/env-example-drift.test.ts', // #403 — .env.example ต้องประกาศทุก env ที่แอปอ่าน (lib/pages/features)
      'scripts/header-tier-badge.test.tsx', // #384 — 5 badge states + the "unknown" case + the 6-screen wiring
      'scripts/svg-path-data.test.ts', // no Figma layer name left in a <path d=…> (the bell shipped four)
      'scripts/discount-code-field.test.tsx', // #363 — โค้ดส่วนลด 3 สถานะ + จอต้องคิดเลขไม่เป็น
      'scripts/charge-status.test.ts', // #363 — หาแถวด้วย chargeId + รอไม่ใช่สำเร็จ + ปักว่า query ห้ามมี limit
      'scripts/reconcile-window.test.ts', // #423 — จอห้ามยอมแพ้ก่อน cron ซ่อม + ปักว่าเลข cron ตรง vercel.json
      'scripts/reconcile-qi.test.ts', // #605 G1 — เลนซ่อมชี่: จ่ายแล้วแต่ชี่ไม่เข้า ต้องถูกหยิบมายิงซ้ำ
      'scripts/order-summary.test.tsx', // #363 — การ์ดสรุปยอด: พิมพ์ quote ไม่คิดเลข + audit คำสัญญารายบรรทัด
      'scripts/payment-method-picker.test.tsx', // #363 — ขายสองวิธี · อีกสองตัวต้องไม่อยู่ใน DOM
      'scripts/qr-screen.test.tsx', // #363 — จอ QR: ห้ามอ้างสำเร็จ/หมดอายุ · ย้อนกลับต้องไม่ยิงอะไร
      'scripts/result-state.test.ts', // #363 — audit 6 สถานะหลังจ่าย: สถานะไหน 'เงินขยับแล้ว' + กดซ้ำช่วยไหม
      'scripts/result-screen.test.tsx', // #363 — จอ result: เครื่องหมายถูกมาจาก paid ไม่ใช่ชื่อสถานะ
      'scripts/use-checkout.test.tsx', // #363 — ✕ ต้องยิง preview ใหม่ · โค้ดผิดห้ามลบราคาทิ้ง
      'scripts/plan-share-invite.test.tsx', // โปรฯ — บล็อกแชร์โค้ดบนหน้าชำระเงินสำเร็จ
      'scripts/course-calendar.test.ts', // คอร์สปฏิทิน — youtubeId + EP ฟรี/เสียเงิน + แพ็กคอร์ส
      'scripts/chat-persona-history.test.tsx', // แชท — ประวัติเสี่ยวมู่/เสี่ยวมี่ แยกกัน
      'scripts/next-path-safety.test.ts', // โปรฯ — กัน open-redirect ของ ?next หลังล็อกอิน
      'scripts/omise-token.test.ts', // #363 — คีย์ v2 เท่านั้น และตั้งทันทีก่อน createToken
      'scripts/v1-add-friend-copy.test.tsx', // #413 — โมดัลเพิ่มเพื่อนของ v1: ป้ายต้องบอกว่าเป็นข้อมูลเพื่อน
      'scripts/v1-sales-closed-pages.test.tsx', // #376 — ปิดการขาย v1 ชั้นหน้า (จุด ①②); .tsx
      'scripts/v1-sales-closed-ctas.test.tsx', // #376 — ปิดการขาย v1 ชั้น CTA (จุด ③④); .tsx
      'scripts/v1-blocking-cta-closed.test.tsx', // #427 — ปุ่มที่ชวนไปซื้อต้องตอบตรงที่กด; .tsx
      'scripts/v1-header-upgrade-closed.test.tsx', // #427 — ป้ายอัพเกรดบน header (16 หน้า); .tsx
      'scripts/bazi-chat-launcher-exit.test.tsx', // #376 A2 — เฝ้าเงื่อนไข !open เท่านั้น · ❌ ไม่ใช่ด่านของ A2 (jsdom ไม่เดินแอนิเมชัน · มิวแทนต์ที่รอดเขียนไว้ในไฟล์); .tsx
      'scripts/v1-menu-package-closed.test.tsx', // #427 — เมนู 2 รายการที่พาไปหน้าขาย; .tsx
      'scripts/csp-payment-path.test.ts', // #493 — CSP อยู่บนเส้นจ่ายเงินเท่านั้น + ฟันของข้อตกลงเรื่อง GTM
      'scripts/analytics-track.test.ts', // CIEL mootech-ga4-instrumentation-001 — ประตูเดียวของ analytics: allowlist · คีย์ต้องห้าม · consent · user_id แบบ hash · เส้นจ่ายเงินไม่ import
      'scripts/bazi-pair-mapper.test.ts', // #357 — pure normalizers + rating band ported from mootech-be
      'scripts/bazi-pair-match-mapper.test.ts', // #357 — the live pair-match mapper + the frozen v1 result block
      'scripts/matching-quota-gate.test.ts', // #357 — ด่านโควตาดวงสมพงษ์ ต้องเป็นหน้าต่างปีปฏิทินเท่ากับ be
      'scripts/compat-tier-quota.test.ts', // #358 Phase 6 — the tiered, monthly ดวงสมพงษ์ ceiling
      'scripts/compat-quota-concurrency-db.test.ts', // #358 Phase 6 — the ceiling under a burst, real pg
      'scripts/consent-store-db.test.ts', // be-retirement 1d — real pg (skipIf !TEST_DATABASE_URL): consent row + onboarded_at in one transaction, production-mode handler, max:1 pool
      'scripts/friend-write-routes.test.ts', // be-retirement 1e — POST /member-with-friend + PUT /profile: identity from the session only, 410 quota body, 400/404
      'scripts/friend-write-db.test.ts', // be-retirement 1e — real pg: BE row shape, member/free quota from member_payment, burst holds 20, own rows only
      'scripts/upload-file-route.test.ts', // be-retirement 1f — friend photo → Supabase Storage: session-bound, type/size/magic-byte refusals, { s3_key } answer
      'scripts/matching-activity-id.test.ts', // #357 — ตู๋จับได้ว่า BOSS/EMPLOYEE/FRIEND ต้องเป็น activity 3 ไม่ใช่ 2
      'scripts/compat-readers-v2-lane.test.ts', // #541 ① the readers stay on the v2 lane
      'scripts/compat-new-friend-selected.test.tsx', // #570 — WIRING: the friend just created becomes person2; .tsx
      'scripts/compat-result-back-destination.test.tsx', // #571 — pure map + WIRING: back returns to the form screen; .tsx
      'scripts/work-comparison.test.ts', // #585 — colleague lane read model: trim / ranking-not-resort / 3 roles or say which is missing
      'scripts/work-compare-callsite.test.ts', // #593 ① — ฟันที่ *จุดเรียก* ของตัวตัดสินโควตา/ฐานข้อมูลล่ม (มิวแทนต์ B ของตู๋รอดทุกไฟล์ที่มีอยู่)
      'scripts/work-compare-call.test.ts', // #585 ก้อน 4 — six meanings from one POST; 503 must never read as 410
      'scripts/colleague-cap-agreement.test.ts', // #585 — three mirrors of the co-worker cap held equal (ตู๋, review of 589)
      'scripts/work-recent-href.test.ts', // #585 — which route a history card opens; pair vs work are not interchangeable
      'scripts/work-history-union-db.test.ts', // #585 — real pg: กิ่ง work ต้องไม่รับ DISTINCT ON ของเลนคู่
      'scripts/qi-model.test.ts', // ระบบชี่ (ก้อน 1) — ตัดรอบวันเขตไทย + reason ledger เป็นข้อความไทย + สตรีคเช็คอิน
      'scripts/missions-screen.test.tsx', // ก้อน 1.2 — จอภารกิจเป็นกระจกของ GET /api/missions (error ≠ ข้อมูล 0)
      'scripts/qi-history-screen.test.tsx', // ก้อน 1.3 — ประวัติชี่เต็ม (ล้ม ≠ "ยังไม่มีรายการ" — บทเรียน #365)
      'scripts/qi-screen.test.tsx', // ก้อน 1.4/1.5 — เช็คอิน · แถวสะสมจาก catalog · ชีตใช้ชี่/ชี่ไม่พอ
      'scripts/referral-hub.test.tsx', // ก้อน 5.1 — hub ชวนเพื่อน (ลิงก์ /invite โค้ดจริง + ข้อความตาม engine)
      'scripts/qi-buy-screen.test.tsx', // ก้อน 1.6 — จอเติมชี่ (ราคาจากแถวจริง · แพ็กปิดขายไม่มีทางเข้า checkout)
      'scripts/qi-checkin-screen.test.tsx', // เฟรม check-in — states (สตรีคเขตไทย · เช็คอินแล้วปุ่มปิด)
      'scripts/invite-landing.test.tsx', // เฟรม invite-landing (ยอมรับ → localStorage ก่อน register · โค้ดเน่าพูดตรง)
      'scripts/invite-look-code-shape.test.ts', // mumate-fe-db-resilience-001 slice 5 — โค้ดแนะนำเพื่อนรับ 3 ถึง 8 หลัก (3 หลักเต็ม 900 ค่า 2026-11-17)
      'scripts/taisui-2570.test.ts', // ciel-os mumate-taisui-2570-001 — หน้าปีชง 2570: สวิตช์ production · ฟรีกับล็อก · เนื้อหาครบ · กลับหน้าหลังล็อกอิน
      'scripts/newyear-solution.test.tsx', // แผนชีวิตปีใหม่ 2570 (/v2/newyear) ประชุม 24 พ.ย. ข้อ 13 — สวิตช์ production · แถมกับแพ็กรายปี · ราคาจาก payment_package · กลับหน้าแผน
      'scripts/profile-gender-sync.test.ts', // ประชุม 24 พ.ย. ข้อ 5 — /api/profile ซิงก์เพศลงตาราง user ที่ตัวคำนวณอ่านจริง + ล้าง cache ดวง (เคสใส่เพศผิดแล้วดวงกลับด้าน)
      'scripts/sw-precache-scope.test.ts', // mumate-fe-db-resilience-001 slice 6 — service worker ไม่ precache ทั้ง public/ (เดิม 1,326 ไฟล์ ราว 130 MB ต่อ browser ใหม่)
      'scripts/line-oa-claim.test.ts', // แอด LINE OA รับ 100 Qi — เช็กเพื่อนกับ LINE ก่อนจ่าย + /api/qi-earn บล็อกโค้ดนี้
      'scripts/edit-profile-screen.test.tsx', // ก้อน 3 — edit-personal-info (PATCH engine · @name แก้ได้ + avatar อัปโหลด)
      'scripts/edit-birth-screen.test.tsx', // ก้อน 3 — edit-birth-data ×4 (โควตา engine · 409→ชีตชี่ไม่พอ · correction sheet)
      'scripts/orders-screen.test.tsx', // ก้อน 3 — order-history + order-receipt (APPROVED เท่านั้น = สำเร็จ · แพ็กชี่ตั้งชื่อถูก)
      'scripts/settings-privacy-screens.test.tsx', // ก้อน 4 — notifications/consent/export/faq/doc (toggle ยิงจริง · ล้มพูดตรง)
      'scripts/fortune-sage.test.tsx', // โหมดเซียน — เซียมซีเสี่ยงทาย (เสี่ยง→ผล 6 หมวด · toggle รัก · 402 · แชร์ earn)
      'scripts/fortune-cards.test.tsx', // โหมดเซียน — oracle/divine (เปิดการ์ด: เลือก 3→เปิด→ผล+น้ำหนัก% · สุ่ม · 402)
      'scripts/fengshui-cards.test.tsx', // ไพ่อาถรรพ์ฮวงจุ้ย (FengshuiScreen: สุ่ม 3/1 · คำถาม+คำตอบ · 402→แลก QI)
      'scripts/newbie-guide.test.tsx', // เส้นทางมือใหม่ (การ์ดหน้าหลัก · นับภารกิจ · มาสคอตอธิบาย · ซ่อน)
      'scripts/onboarding-tour.test.tsx', // ทัวร์แนะนำแอป 8 ขั้น (สเปก FTUE 2026-10-14)
      'scripts/newcomer-coach.test.tsx', // คนใหม่หาธาตุก่อนสมัคร (บังคับกดขั้นกรอก) 2026-10-14
      'scripts/element-finder-newcomer-result.test.tsx', // ผลธาตุคนใหม่โชว์เต็มจอ ไม่ล็อกไปล็อกอิน — เปิดหน้าจริง (gafiw 2026-11-27)
      'scripts/newcomer-coach.test.tsx', // คนใหม่หาธาตุก่อนสมัคร (บังคับกด) 2026-10-14
      'scripts/home-v3-round1.test.tsx', // หน้าหลัก v3 รอบแรก: ชิป QI · ทางลัด 4 ช่อง · ป๊อปอัป Limited time (ประชุม 24 พ.ย. ข้อ 1 · 2026-11-27)
      'scripts/home-v3-fortune-card.test.tsx', // หน้าหลัก v3 ชิ้นที่ 2: การ์ดดวงวันนี้ตามดีไซน์ (2026-11-30)
      'scripts/home-v3-week-strip.test.tsx', // หน้าหลัก v3 ชิ้นที่ 5: แถบ 7 วันบนการ์ดดวง (2026-11-30)
      'scripts/home-v3-card-fit.test.tsx', // หน้าหลัก v3 ชิ้นที่ 25: การ์ดดวงพอดีจอแรก แบบ D (2026-12-07)
      'scripts/home-v3-release-fixes.test.ts', // home v3 slice 26 — D1 ตัดป้ายผังดวงสำหรับเพื่อนในแอป · D5 ชื่อแพ็กเกจบนป๊อปอัป
      'scripts/home-v3-ga.test.tsx', // home v3 slice 28 — GA ก่อนปล่อย: ชื่อหน้า · ล้างค่าค้าง · home_click · utm พุช
      'scripts/home-v3-prod-fixes.test.tsx', // home v3 slice 32 — ปุ่มกลับ · แบนเนอร์เป็นวง · หน้าแรกเลื่อนติด
      'scripts/release-review-fixes.test.tsx', // mumate-home-v3-001 slice 29 — fixes from the pre-release review
      'scripts/release-parts.test.tsx', // mumate-home-v3-001 slice 30 — parts closed on production, checkout length
      'scripts/home-v3-fomo-qi.test.tsx', // หน้าหลัก v3 ชิ้นที่ 3: +N ฟรี บนชิป QI กับแถบเช็คอินต่อเนื่อง (2026-11-30)
      'scripts/home-v3-fomo-free.test.tsx', // หน้าหลัก v3 ชิ้นที่ 4: แถบส้มเซียมซีฟรีกับป้ายฟรีวันนี้ (2026-11-30)
      'scripts/home-v3-share.test.tsx', // หน้าหลัก v3 ชิ้นที่ 6: แชร์ให้เพื่อนบนการ์ดดวง (2026-11-30)
      'scripts/home-v3-element-goal.test.tsx', // หน้าหลัก v3 ชิ้นที่ 7: ข้อความภารกิจ 5 ธาตุในแถบใต้คำทักทาย (2026-11-30)
      'scripts/fomo-set1.test.tsx', // FOMO ชุด 1 (ชิ้นที่ 8): หัวการ์ดเช็คอิน + ปุ่มเสี่ยงฟรีวันนี้ (2026-12-01)
      'scripts/fomo-set2.test.tsx', // FOMO ชุด 2 (ชิ้นที่ 9): ใบเซียมซีหายาก + วันทองในปฏิทิน (2026-12-01)
      'scripts/fomo-set3.test.tsx', // FOMO ชุด 3 (ชิ้นที่ 10): จำนวนคนเปิดดวงวันนี้ + แจ้งเตือนเช้าวันที่ควรเลี่ยง (2026-12-01)
      'scripts/fomo-set4b.test.tsx', // FOMO ชุด 4 ส่วนสอง (ชิ้นที่ 11): 13 ส่งผลให้เพื่อน + 03 เพื่อนที่เปิดดวงวันนี้ (2026-12-02)
      'scripts/friends-list-match.test.tsx', // รายชื่อเพื่อน: กรองตามธาตุ + % เข้ากัน (ชิ้นที่ 16, 2026-12-02)
      'scripts/friends-page-figma.test.tsx',
      'scripts/friend-requests.test.tsx',
      'scripts/home-upgrade-pill.test.tsx',
      'scripts/limited-offer-open.test.tsx',
      'scripts/comeback-offer.test.ts', // bug report 7 — 7 days after a bought package ended: who, which package, and refused at checkout for anybody else
      'scripts/renewal-offer.test.ts', // the renewal offer (7-day round): a member's own 15 minutes, at the popup and at checkout, never beside the comeback offer
      'scripts/renewal-offer-popup.test.tsx', // the renewal card: the sample's words, server prices, never on a payment screen
      'scripts/promo-popup-off-member-payment.test.tsx', // home's pop-up never opens over the Mumate+ / Pro payment screens
      'scripts/friend-requests-db.test.ts', // หน้าเพื่อนตาม Figma: ซ่อน/บล็อก/รายงาน · ส่วนตัว · ดวงคู่จากหน้าเพื่อน (ชิ้นที่ 19, 2026-12-02)
      'scripts/in-app-friends-open-db.test.ts', // friends in the app before it opens to everyone: gone accounts, no birth province, D9 (slice 31, 2026-12-14)
      'scripts/push-allowed-db.test.ts', // no push to a deleted/paused account or to a member who turned all notifications off (slice 31 part 4, 2026-12-14)
      'scripts/fomo-set5.test.tsx', // FOMO ชุด 5 (ชิ้นที่ 12): การ์ดความคืบหน้าคอร์ส + รางวัลเรียนจบ (2026-12-02)
      'scripts/home-favourites-account.test.ts', // ฟีเจอร์โปรดจำกับบัญชี (ชิ้นที่ 14, 2026-12-02)
      'scripts/course-done.test.tsx', // หน้าจบคอร์ส (ชิ้นที่ 15, 2026-12-02)
      'scripts/notifications-calendar-centre.test.tsx', // แจ้งเตือนวันดี/วันควรระวัง + ศูนย์แจ้งเตือน (ชิ้นที่ 17–18, 2026-12-02)
      'scripts/plan-expiry-notice.test.tsx', // bug report 2: the notice before a package ends
      'scripts/fomo-set4.test.tsx', // FOMO ชุด 4 ส่วนแรก (ชิ้นที่ 11): เพื่อนในแอปจากโค้ดชวนเพื่อน + 06 หน้าเลือกคน + 04 หน้าแรก (2026-12-01)
      'scripts/somphong-figma.test.ts', // ดวงสมพงศ์ หน้าแรก + พื้นหลังหน้าเช็คความสมพงศ์ ตาม Figma เป๊ะ (2026-12-02)
      'scripts/inapp-hide-birth.test.ts', // เพื่อนในแอป: ซ่อนวันเกิด เวลาเกิด เสาดวง และตารางดวงในหน้าผล (2026-12-02)
      'scripts/daily-fortune-reminder.test.tsx', // แจ้งเตือนดวงประจำวัน: cron at-most-once · สิทธิ์ฟรี 7 วัน · ตั้งเวลา · sw notificationclick (ประชุม 24 พ.ย. ข้อ 6 · 2026-11-27)
      'scripts/friends-list-screen.test.tsx', // หน้ารายชื่อเพื่อน /v2/friends + การ์ดเพื่อนบนโปรไฟล์ (ประชุม 24 พ.ย. ข้อ 3 · 2026-11-27)
      'scripts/friend-reading-route.test.ts', // ดูดวงเพื่อน: ใบเสนอราคา + คำนวณก่อนหักชี + สล็อตฟรี Pro 10 คน (ข้อ 2 · 2026-11-27)
      'scripts/friend-reading-free-gaps-db.test.ts', // ดูดวงเพื่อน slice 31: กดซ้อนระหว่างจ่าย + ล็อกวันเกิดหลังเปิด (real pg)
      'scripts/friend-fortune-screen.test.tsx', // จอดูดวงเพื่อน: ถามราคาก่อน · ยืนยัน 30 ชี · ชีไม่พอ · ไม่หักเมื่อคำนวณล้ม (ข้อ 2 · 2026-11-27)
      'scripts/qi-earn-allowlist.test.ts', // /api/qi-earn รับเฉพาะรหัสที่ผู้ใช้กดเองได้ (ปิดช่องโหว่รับรางวัลเอง · 2026-11-27)
      'scripts/siamsi-page.test.ts', // ไพ่เซียมซีเคี้ยงคุง หน้าในแอป (ยังปิด) 2026-10-15
      'scripts/free-tier-limits.test.tsx', // ฟรี: ปฏิทิน 7 วัน · ไพ่รวม 1 ครั้ง/วัน · แอดวานซ์เบลอ · คะแนนสากล (2026-10-20)
      'scripts/course-video-flow.test.tsx', // ลิงก์ใน /ops → หน้าคอร์ส ready/▶ ดู/ปก+เล่น (2026-10-21)
      'scripts/course-grant.test.tsx', // สิทธิ์คอร์สจากแอดมิน/โค้ด + หน้ารับคอร์ส (2026-10-21)
      'scripts/ai-training-consent.test.tsx', // ยินยอมใช้คำถามพัฒนา AI (2026-10-22)
      'scripts/pdpa-reconsent.test.tsx', // ยอมรับนโยบายฉบับปรับปรุง (CIEL mumate-pdpa-reconsent-001)
      'scripts/one-book-screen.test.tsx', // บริการ one-book (Your Life Code) — hero/ราคา/CTA ไลน์ + accordion 15 ด้าน
      'scripts/sinsae-screen.test.tsx', // บริการ sinsae (ดูดวงส่วนตัว กับซินแส) — 3 แพ็ก + trust bar + CTA ไลน์

      'scripts/sacred-map-screen.test.tsx', // บริการ sacred-map — ธาตุ→ทิศ/สีมงคล (เบญจธาตุ) + empty state
      'scripts/sacred-travel-dur.test.ts', // P3-16 — fmtDur เวลาเดินทางเป็น ชม./นาที (ไม่โชว์นาทีดิบเป็นพัน)
      'scripts/manifest-screen.test.tsx', // บริการ manifest — goals+tasks+progress+checkin (ต่อ engine)
      'scripts/compat-format.test.ts', // P3-17 — formatCompatBirth delegate + toBuddhistYear/toGregorianYear
      'scripts/service-cta.test.ts', // #359 — CTA ต่อใบบนการ์ดบริการ (แมทช์/สั่งทำ/เปิดไพ่/…) + href couple/coworker
      'scripts/api-grade.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/backend-hint.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/bazi-bridge.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/bazi-share.test.ts', // ดวงธาตุที่แชร์ ฝังผังปาจื่อไปกับ fullText (เอ็ม 2026-09-26)
      'scripts/birth-from-user.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calc-badges.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calc-compute-validation.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calc-elements.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calc-enrichment-labels.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calc-map-enrichment.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calc-map-pillars.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calc-map-timeline.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calendar-month-pipe.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calendar-month.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calendar-phase0.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calendar-pillar-shape.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/calendar-view-state.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/card-rules.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/chart-cache.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/chat-access.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/chat-greeting.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/chat-session-store.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/chat-stream-parser.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/check-omise-key-inlined.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/colleague-candidates.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/compat-mascot-proxy.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/compat-recent.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/compat-tone.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/compatibility-result.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/compatibility.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/compute-source.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/cta-ready.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/day-cell-style.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/day-detail-cache.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/day-detail-facet-order.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/day-detail-fetch.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/destiny-zone-mappers.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/first-run-gate.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/first-run-source.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/gate-compass.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/grade-scale.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/home-fortune-best-worst.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/home-fortune-fields.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/home-loading.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/home-persona-fields.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/login-state.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/maintenance-allowlist.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/matching-target.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/mock-day-detail.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/month-cache.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/ops-activity.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/ops-calculator-usage.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/ops-gate.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/ops-health.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/health-route.test.ts', // mumate-infra-move-001 slice 1 — /api/health is a real DB round trip, never a constant
      'scripts/db-stall-pg.test.ts', // opt-in disposable real-socket fault proof
      'scripts/db-stall-money.test.ts', // opt-in synthetic payment and QI invariants
      'scripts/db-stall-bazi-audit.test.ts', // opt-in exact deployed bazi source; reproduces existing QI race
      'scripts/ops-metrics.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/ops-pr56-ai-quota.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/ops-pr56-points-breakdown.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/pay-gate.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/percent-scale.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/personalization-mascot.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/profile-can-submit.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/reconcile-expiry.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/reconcile-flag.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/reconcile-rule.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/register-params.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/render-gate.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/returning-result.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/summary-cache.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/tier-percent.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/usage-core.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/use-current-user.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/use-submit.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/user-api-parity.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/user-cache.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/welcome-target.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/what-if-infra.test.ts', // #334 migrated tsx-lane→vitest
      'scripts/planner-order.test.ts',
      'scripts/planner-recovery-routes.test.ts',
      'scripts/planner-guest-db.test.ts',
      'scripts/planner-my-books.test.tsx',
      'scripts/planner-support-clean.test.tsx',
      'scripts/crm-signup.test.ts',
    ],
  },
  resolve: {
    alias: { '@': rootDir },
  },
})
