import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { retiredV1Target } from './lib/v1-retired-routes';

// Maintenance gate.
//   MAINTENANCE_MODE=on        -> show /maintenance to everyone (server-side env, NOT public)
//   MAINTENANCE_BYPASS_KEY=xxx -> devs open `?bypass=xxx` once to set a cookie and pass through
// Turn off by setting MAINTENANCE_MODE to anything other than 'on' (or removing it).
const BYPASS_COOKIE = 'mnt_bypass';

// Glass Box console gate (#bazi-chat-anti-drift v2, Track B2).
//   GLASS_BOX_KEY=xxx -> ซินแส opens `?key=xxx` once to set a cookie and reach /glass-box.
// This is ORTHOGONAL to maintenance: the trace console is an internal ซินแส tool, so it must
// stay locked even when the site is fully live (maintenance off). Separate secret, separate cookie.
const GLASS_BOX_COOKIE = 'gb_access';

// What If campaign gate (temporary launch layer).
//   WHATIF_KEY=xxx -> tester opens `/what-if?key=xxx` once to set a cookie and reach /what-if.
// This is independent of maintenance and protects both the page and the generation proxy so
// AI cost cannot leak before launch. Unconfigured means the whole surface is hidden.
const WHATIF_COOKIE = 'whatif_access';
const WHATIF_PLAYED_COOKIE = 'whatif_played';

// Ops dashboard gate (#mumate-ops-dashboard-phase1).
//   OPS_DASHBOARD_KEY=xxx -> internal-only. Unlike Glass Box/What If, entry is a form submit
//   (passkey + name dropdown) via POST /api/ops/login, not a `?key=` link — so this guard only
//   checks the cookie/env at the edge. The page itself (getServerSideProps) renders the gate
//   form when the cookie is missing/invalid. Fail closed: unconfigured = feature hidden.
const OPS_COOKIE = 'ops_access';

// Launch console gate (#606 go-live button).
//   LAUNCH_KEY=xxx -> the ONE person who runs the launch (เอ็ม) opens `/launch?key=xxx` once to set a
//   cookie and reach the launch console + its /api/launch/* actions. Independent of maintenance and the
//   v2 gate ON PURPOSE: it must stay reachable WHILE the site is still in maintenance and v2 is locked,
//   because that is exactly when the launch is pressed. Fail closed: unconfigured = console hidden.
const LAUNCH_COOKIE = 'launch_access';

// MuMate v2 preview gate.
//   V2_PREVIEW_KEY=xxx -> team-only. Entry is a form submit (passkey) via POST /api/v2/login,
//   not a `?key=` link — so this guard only checks the cookie/env at the edge. `/v2` itself renders
//   the gate form (getServerSideProps) when the cookie is missing/invalid. Fail closed:
//   unconfigured = the whole /v2 preview surface (pages + BFF) is hidden.
const V2_COOKIE = 'v2_access';

function noStore(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'no-store, must-revalidate');
  return res;
}

// Returns a response when the request targets the Glass Box surface (page or its BFF), otherwise
// null so the normal middleware flow continues. Fails closed: with no key configured, the console
// does not exist. The same cookie protects both /glass-box and /api/glass-box/* (same-origin
// fetch sends it automatically), so the test-birth trace BFF can never be hit without the key.
function guardGlassBox(req: NextRequest): NextResponse | null {
  const { pathname, searchParams } = req.nextUrl;
  const isGlassBox =
    pathname === '/glass-box' ||
    pathname.startsWith('/glass-box/') ||
    pathname.startsWith('/api/glass-box');
  if (!isGlassBox) return null;

  const key = process.env.GLASS_BOX_KEY;
  // Fail closed: unconfigured -> hide the console behind the existing deny surface.
  if (!key) return noStore(NextResponse.rewrite(new URL('/maintenance', req.url)));

  // Already holds a valid access cookie -> pass through.
  if (req.cookies.get(GLASS_BOX_COOKIE)?.value === key) {
    return noStore(NextResponse.next());
  }

  // Opens the secret link `?key=<GLASS_BOX_KEY>` -> set cookie, redirect to a clean URL, pass through.
  if (searchParams.get('key') === key) {
    const url = req.nextUrl.clone();
    url.searchParams.delete('key');
    const res = NextResponse.redirect(url);
    res.cookies.set(GLASS_BOX_COOKIE, key, {
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
      maxAge: 60 * 60 * 24, // 24h
    });
    return noStore(res);
  }

  // No valid key -> hide the console.
  return noStore(NextResponse.rewrite(new URL('/maintenance', req.url)));
}

function guardWhatIf(req: NextRequest): NextResponse | null {
  const { pathname, searchParams } = req.nextUrl;
  const isWhatIf =
    pathname === '/what-if' ||
    pathname.startsWith('/what-if/') ||
    pathname === '/api/what-if' ||
    pathname.startsWith('/api/what-if/');
  if (!isWhatIf) return null;

  const key = process.env.WHATIF_KEY;
  // Fail closed: unconfigured -> hide the campaign and proxy behind maintenance.
  if (!key) return noStore(NextResponse.rewrite(new URL('/maintenance', req.url)));

  if (req.cookies.get(WHATIF_COOKIE)?.value === key) {
    return noStore(NextResponse.next());
  }

  if (searchParams.get('key') === key) {
    const url = req.nextUrl.clone();
    url.searchParams.delete('key');
    const res = NextResponse.redirect(url);
    res.cookies.set(WHATIF_COOKIE, key, {
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
      maxAge: 60 * 60 * 24, // 24h
    });
    return noStore(res);
  }

  return noStore(NextResponse.rewrite(new URL('/maintenance', req.url)));
}

// Returns a response when the request targets the Ops surface, otherwise null. `/api/ops/login`
// is always reachable when the key is configured (it validates the submitted passkey itself and
// is how the cookie gets set in the first place). `/ops` itself always passes through when the
// key is configured — its getServerSideProps re-checks the cookie and renders the gate form or
// the dashboard accordingly. Every OTHER /api/ops/* route (health, metrics, activity) is a data
// endpoint and is denied here without a valid cookie (defense in depth — each of those routes
// also re-validates the cookie itself, per too's review note: don't rely on the edge gate alone).
function guardOps(req: NextRequest): NextResponse | null {
  const { pathname } = req.nextUrl;
  const isOps = pathname === '/ops' || pathname.startsWith('/ops/') || pathname.startsWith('/api/ops');
  if (!isOps) return null;

  const key = process.env.OPS_DASHBOARD_KEY;
  if (!key) return noStore(NextResponse.rewrite(new URL('/maintenance', req.url)));

  if (pathname === '/api/ops/login') return noStore(NextResponse.next());

  const authenticated = req.cookies.get(OPS_COOKIE)?.value === key;
  if (authenticated) return noStore(NextResponse.next());

  if (pathname === '/ops') return noStore(NextResponse.next());

  if (pathname.startsWith('/api/ops')) {
    return noStore(NextResponse.json({ error: { message: 'Not authenticated' } }, { status: 401 }));
  }

  return noStore(NextResponse.redirect(new URL('/ops', req.url)));
}

// Payment-lane Content-Security-Policy (#493).
//
// We keep our own card inputs (features/v2-shop/components/CardForm.tsx) instead of Omise's iframe —
// a decision recorded in #446 — so any script that runs on these screens can read the card number out
// of the DOM. The header below is the browser-enforced list of what those screens may load and talk to.
//
// SCOPE IS DELIBERATELY THE PAYMENT SCREENS ONLY, not the app. Two reasons: the rest of /v2 has never
// been audited for what it loads, and Google Tag Manager (pages/_app.tsx:36-42) is a console through
// which anyone with access injects JavaScript with no PR, no review and no deploy. Feem decided
// 2026-08-28: GTM stays everywhere else and is SHUT OUT of the payment lane. That is why `script-src`
// carries no 'unsafe-inline' — the GTM loader is an inline script, so omitting it is what blocks it.
//
// 'unsafe-inline' remains on style-src ONLY: React writes `style` attributes and Next ships a style
// block, and inline CSS cannot exfiltrate a card number the way a script can.
const PAYMENT_LANE_PREFIXES = ['/v2/shop/checkout', '/v2/shop/qrcode', '/v2/shop/result', '/planner/order'] as const;

function isPaymentLane(pathname: string): boolean {
  return PAYMENT_LANE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// 🔴 Every entry below was found by LOADING THE PAGE IN CHROMIUM under the policy, not by reading the
// source. Two of them are invisible from the served HTML and the first draft of this list missed both:
// the Google Fonts stylesheets are `@import`s inside styles/globals.css:1-6, and Next's dev server
// evaluates strings for HMR. Reading the markup would never have shown either.
//
// 'unsafe-eval' is DEVELOPMENT ONLY. A production build does not need it — measured on `npm run build`
// + `next start`: no eval violation appears, only the two below. Keeping it out of production is the
// whole point, so it is keyed on NODE_ENV === 'development' and never on "not production", which would
// hand it to the test environment as well and let a spec pass on a policy prod never sees.
const isDev = process.env.NODE_ENV === 'development';

const PAYMENT_LANE_CSP = [
  "default-src 'self'",
  // cdn.omise.co serves omise.js (pages/_document.tsx:19), which tokenises the card in the browser.
  // 'unsafe-eval' in dev only: `next dev` compiles modules through eval for HMR, so without it the
  // checkout screen does not render at all locally. Production builds do not evaluate strings.
  `script-src 'self' https://cdn.omise.co${isDev ? " 'unsafe-eval'" : ''}`,
  // 🔴 BOTH Omise hosts, and the card one is NOT api.omise.co. omise.js keeps its own config: the
  // 32,718-byte script served from the CDN declares `vaultUrl:"https://vault.omise.co"` and
  // `interfaceUrl:"https://api.omise.co"`, and `createToken` posts to `this.config.vaultUrl` + /tokens
  // while `createSource` (PromptPay) goes to the interface URL + /sources/. Verified in Chromium: with
  // vault.omise.co missing, POST vault.omise.co/tokens raises a connect-src violation and never leaves
  // the browser — i.e. the policy allowed PromptPay and silently forbade every card payment.
  //
  // ⛔ Do not "check this against features/v2-shop/omise-token.ts". That file names no host at all — it
  // calls O.createToken and the destination lives inside a script we do not own. An earlier version of
  // this comment cited it as the source, which is why the wrong host survived three review passes: the
  // evidence that would contradict it was never in the file being pointed at. Check cdn.omise.co/omise.js.
  "connect-src 'self' https://api.omise.co https://vault.omise.co",
  // The PromptPay QR is an <Image> served straight from Omise (next.config.mjs:34, unoptimized).
  "img-src 'self' data: https://api.omise.co",
  // fonts.googleapis.com serves the six @import-ed stylesheets in styles/globals.css:1-6, and those
  // stylesheets in turn fetch their font files from fonts.gstatic.com. Self-hosting them would remove
  // both origins and is worth doing — tracked as mojisejr/mootech-fe#506, not widened into this one.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  // No iframes at all on these screens. This is what shuts out the GTM <noscript> frame
  // (pages/_document.tsx:22-30). 3-D Secure is NOT affected: the bank is reached by a top-level
  // navigation (pages/v2/shop/checkout.tsx:88 sets window.location.href), which CSP does not police.
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  // Our own forms post to us. The bank hand-off is a navigation, not a form submit.
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

// Attaches the payment-lane CSP to a response when the REQUEST targets that lane. Keyed on the request
// path, not on where the response ends up, so a rewrite to /maintenance is still covered and the rule
// stays something a test can state in one line.
function withPaymentLaneCsp(req: NextRequest, res: NextResponse): NextResponse {
  const path = req.nextUrl.pathname;
  const privatePlanner = path.startsWith('/planner/o/') || path === '/planner/my' || path === '/planner/resume' || path === '/ops/planner';
  if (!isPaymentLane(path) && !privatePlanner) return res;
  if (privatePlanner) {
    res.headers.set('Cache-Control', 'no-store');
    res.headers.set('Referrer-Policy', 'no-referrer');
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  res.headers.set('Content-Security-Policy', privatePlanner ? PAYMENT_LANE_CSP.replace(/ https:\/\/(?:cdn|api|vault)\.omise\.co/g,'') : PAYMENT_LANE_CSP);
  return res;
}

// Returns a response when the request targets the v2 preview surface, otherwise null. Mirrors
// guardOps: `/api/v2/login` is always reachable when the key is configured (it validates the
// submitted passkey and is how the cookie gets set). `/v2` itself passes through so its
// getServerSideProps can render the gate form when unauthenticated. Every OTHER /api/v2/* route is
// a data endpoint denied here without a valid cookie (defense in depth — each such route should
// also re-check the cookie itself). Fail closed: no key configured -> whole surface hidden.
// ⛔ DO NOT REMOVE THIS GATE UNTIL mojisejr/mootech-fe#605 IS CLOSED. It was removed once, on
// 2026-09-08, inside c959aa8 ("rebuild /v2/destiny") as one bullet among twelve files, and reached
// production at 20:24 +07 that day. What that opened AT THE TIME: Omise v2 was still in TEST mode and
// NOTHING in lib/payment checks the mode, so any visitor who could sign in with Google/LINE could pay
// with an Omise test card and receive a REAL member_subscription row / REAL engine QI. Verified no one
// did (`select count(*) from v2_payment where created_at > '2026-09-08 20:24+07'` → 0) before this revert.
// (Owner statement 2026-09-13: Omise v2 on production now runs LIVE keys and has been proven end to end.
// The gate stays for the reason #606 gives — launch order — not because of test mode any more.)
//
// The removal is CORRECT — but it is step 3 of mojisejr/mootech-fe#606, and #606 gates itself on #605:
// a real charge must settle and the buyer must actually receive what they paid for FIRST. When that day
// comes, follow #606 B3 (make the gate open only when V2_PREVIEW_KEY is UNSET, so launch is one variable
// and not a code change) — do not delete these lines by hand again.
// Launch console guard — mirrors guardGlassBox (secret `?key=` link → httpOnly cookie → edge check).
// Fail closed: no LAUNCH_KEY configured → the console does not exist. Same cookie protects the page
// and /api/launch/* (same-origin fetch sends it), so the go-live/rollback actions can never be hit
// without the key. Runs BEFORE maintenance/v2 gates so เอ็ม can reach it while the site is still closed.
function guardLaunch(req: NextRequest): NextResponse | null {
  const { pathname, searchParams } = req.nextUrl;
  const isLaunch = pathname === '/launch' || pathname.startsWith('/launch/') || pathname.startsWith('/api/launch');
  if (!isLaunch) return null;

  const key = process.env.LAUNCH_KEY;
  if (!key) return noStore(NextResponse.rewrite(new URL('/maintenance', req.url)));

  if (req.cookies.get(LAUNCH_COOKIE)?.value === key) return noStore(NextResponse.next());

  if (searchParams.get('key') === key) {
    const url = req.nextUrl.clone();
    url.searchParams.delete('key');
    const res = NextResponse.redirect(url);
    res.cookies.set(LAUNCH_COOKIE, key, {
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
      maxAge: 60 * 60 * 24, // 24h
    });
    return noStore(res);
  }

  // No valid key: API → 401 JSON (never the 200 maintenance HTML); page → hidden behind maintenance.
  if (pathname.startsWith('/api/launch')) {
    return noStore(NextResponse.json({ error: { message: 'Not authenticated' } }, { status: 401 }));
  }
  return noStore(NextResponse.rewrite(new URL('/maintenance', req.url)));
}

function guardV2(req: NextRequest): NextResponse | null {
  const { pathname } = req.nextUrl;
  const isV2 = pathname === '/v2' || pathname.startsWith('/v2/') || pathname.startsWith('/api/v2');
  if (!isV2) return null;

  // 🔴 Omise webhook exemption — MUST come BEFORE the V2_PREVIEW_KEY read below (#355). The webhook's
  // caller is Omise's machine, not a browser, so it carries no v2_access cookie and its ONLY real gate
  // is the HMAC signature verified inside the route. If it fell through to `if (!key)` it would be
  // rewritten to /maintenance, and rewrite returns HTTP 200 → Omise reads 2xx as "delivered" and never
  // retries → a card was charged and NOBODY is provisioned, with no failed-delivery queue to notice.
  // That day is launch day: removing the preview gate (#247) means removing V2_PREVIEW_KEY, which is
  // exactly when `if (!key)` starts firing. Exact === (never startsWith): the only unauthenticated path
  // here is this one literal; `/webhookX` or `/webhook/extra` must still 401. The route itself fails
  // closed on a missing signing secret — this exemption only skips the COOKIE gate, not the signature.
  if (pathname === '/api/v2/payment/webhook') return noStore(NextResponse.next());
  // Same exemption for the Beam Checkout webhook (pages/api/v2/payment/webhook-beam.ts) — a second
  // provider's machine, same reasoning, same exact-match rule. Both paths stay open together so a delivery
  // that arrives after PAYMENT_GATEWAY flips (either direction) still reaches its own route.
  if (pathname === '/api/v2/payment/webhook-beam') return noStore(NextResponse.next());
  // QStash push delivery (pages/api/v2/push/fire.ts) — a machine caller like the two webhooks: no cookie, its gate
  // is the QStash signature checked inside the route (fails closed). Answered with a gate page instead, QStash
  // reads 200 as delivered and the reminder is lost (research fe-vercel-inventory B9, mumate-vercel-to-do-001 slice 2).
  if (pathname === '/api/v2/push/fire') return noStore(NextResponse.next());
  // Planner book builder (pages/api/v2/planner/worker.ts) — a machine caller like the ones above: no cookie, its gate is
  // PLANNER_WORKER_SECRET checked inside the route (fails closed).
  if (pathname === '/api/v2/planner/worker') return noStore(NextResponse.next());

  // 🔴 #606 B3 (2026-09-20, เอ็มพบ live): นี่คือ step ที่คอมเมนต์ด้านบน (บรรทัด ~234) บอกไว้ล่วงหน้าว่าต้องทำ
  // ตอน launch จริง แต่ยังไม่เคยถูกทำ — ผลคือกด "เปิดระบบ" (goLive() ลบ V2_PREVIEW_KEY) แล้ว /v2 ล็อกเข้า
  // maintenance ถาวรทันที ไม่ว่า MAINTENANCE_MODE จะเป็นอะไร เพราะ guard นี้ fail-closed เมื่อไม่มีคีย์
  // (เดิม: rewrite /maintenance). ตอนนี้ preview gate หมดหน้าที่แล้ว (ผ่าน #605 ตามคอมเมนต์เดิม) — เมื่อไม่มี
  // คีย์ตั้งไว้ (unset = launch แล้ว) ให้ "ปล่อยผ่าน guard นี้" (return null) แทน fail-closed.
  //
  // 🔴 return null ไม่ใช่ next() (2026-09-23): ถ้าคืน next() ที่นี่ = guardV2 short-circuit ก่อนถึง
  // maintenance gate ⇒ ตอน launch-day (MAINTENANCE_MODE=on + คีย์ถูกลบแล้ว) /v2 และ path เลียนแบบ webhook
  // (/webhook/extra) จะหลุด maintenance ทั้งหมด (เทส maintenance-allowlist/webhook-beam-gate แดง). คืน null
  // ให้ตกไปที่ route() ต่อ: maintenance OFF → ปลายทาง `MAINTENANCE_MODE !== 'on'` คืน next() (เปิดผ่านเหมือนเดิม);
  // maintenance ON → maintenance gate คุม /v2 ตามปกติ (เฉพาะ exact webhook/auth/cron/health เท่านั้นที่ผ่าน).
  const key = process.env.V2_PREVIEW_KEY;
  if (!key) return null;

  if (pathname === '/api/v2/login') return noStore(NextResponse.next());

  const authenticated = req.cookies.get(V2_COOKIE)?.value === key;
  if (authenticated) return noStore(NextResponse.next());

  if (pathname === '/v2') return noStore(NextResponse.next());

  if (pathname.startsWith('/api/v2')) {
    return noStore(NextResponse.json({ error: { message: 'Not authenticated' } }, { status: 401 }));
  }

  return noStore(NextResponse.redirect(new URL('/v2', req.url)));
}

// v1 is retired by redirect (CIEL mumate-be-retirement-001 slice 2a, plan rev 0.4 R1). The table and the
// reasoning live in lib/v1-retired-routes.ts; this is the only place it is applied. Called at the two exits
// where a request is about to REACH THE APP (maintenance off, or a valid bypass cookie), never before the
// maintenance gate: while maintenance is on, a v1 URL still gets the maintenance page like every other page,
// so the maintenance gate stays the outermost one (#606) and its containment tests hold as written.
// 307 + no-store, not 308: a 308 is cached by browsers indefinitely, so removing this rule would not reach
// anyone who had followed it once. The query string is kept (req.nextUrl.clone()).
// To turn it off: delete this function and its two call sites in route(). The v1 pages are still in the tree.
const SHARE_FALLBACK_CODE = 'MUMATE';

function redirectRetiredV1(req: NextRequest): NextResponse | null {
  // ลิงก์แชร์ที่สร้างตอนดึงโค้ดเชิญไม่ได้ (/?c=<id>, 2026-10-06) → ส่งไปหน้า invite ที่อ่านสแนปช็อต ?c ได้
  // (เดิม / → /v2 หน้าแรก ผู้รับไม่เห็นผลที่แชร์)
  if (req.nextUrl.pathname === '/' && req.nextUrl.searchParams.get('c')) {
    const url = req.nextUrl.clone();
    url.pathname = `/invite/${SHARE_FALLBACK_CODE}`;
    return noStore(NextResponse.redirect(url, 307));
  }
  const target = retiredV1Target(req.nextUrl.pathname);
  if (!target) return null;
  const url = req.nextUrl.clone();
  url.pathname = target;
  return noStore(NextResponse.redirect(url, 307));
}

function redirectWhatIfFirstVisit(req: NextRequest): NextResponse | null {
  if (req.nextUrl.pathname !== '/') return null;

  const key = process.env.WHATIF_KEY;
  if (!key) return null;

  // Temporary B-layer test gate: only testers who hold `whatif_access` get redirected.
  // Launch switch: remove this `whatif_access` condition so first-visit redirect applies to everyone.
  if (req.cookies.get(WHATIF_COOKIE)?.value !== key) return null;
  if (req.cookies.get(WHATIF_PLAYED_COOKIE)?.value) return null;

  return noStore(NextResponse.redirect(new URL('/what-if', req.url)));
}

// 🔴 #605/#606 B1' — THE PAYMENT-LANE CSP IS ATTACHED HERE, AT THE ONE POINT EVERY RESPONSE PASSES
// THROUGH, and no longer inside the `if (v2)` branch below.
//
// It used to hang off guardV2's return value, which quietly made the CSP depend on a GATE rather than on
// the REQUEST. That coupling is what pushed the #247 launch change into keeping guardV2 alive and
// returning next() for everything — the comment it left behind said so: returning null "would drop the
// CSP on the payment path and break the Omise iframe". The cost was that /v2 could then never reach the
// maintenance gate below (the MAINTENANCE_MODE check in route()) — the single outer gate that #606's
// step order depends on. So the launch either keeps the CSP or keeps maintenance able to cover /v2,
// and it must keep both.
//
// Attaching it out here decouples them: withPaymentLaneCsp keys on the REQUEST path (see its own note),
// so a maintenance rewrite is covered too, and guardV2 is free to return null at launch without taking
// the payment lane's CSP with it. Behaviour today is identical — every PAYMENT_LANE_PREFIXES path is
// under /v2 and therefore already passed through guardV2 — which is exactly what makes it safe to move
// now, before the launch change needs it.
// Baseline security headers on EVERY response (pentest hardening, ก). These are additive and safe —
// they do NOT include a site-wide Content-Security-Policy (the app loads GTM's inline script and the
// rest of /v2 is un-audited for what it loads, per the payment-lane note above; a blanket CSP would
// break them). The payment lane keeps its own strict CSP via withPaymentLaneCsp — its frame-ancestors
// 'none' is honored over the SAMEORIGIN below on those screens.
//   X-Content-Type-Options: nosniff  — stop MIME sniffing
//   X-Frame-Options: SAMEORIGIN      — clickjacking guard (LINE LIFF/webview open standalone, not iframed)
//   Referrer-Policy                  — don't leak full URLs cross-origin
function withBaselineSecurityHeaders(res: NextResponse): NextResponse {
  if (!res.headers.has('X-Content-Type-Options')) res.headers.set('X-Content-Type-Options', 'nosniff');
  if (!res.headers.has('X-Frame-Options')) res.headers.set('X-Frame-Options', 'SAMEORIGIN');
  if (!res.headers.has('Referrer-Policy')) res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return res;
}

export function middleware(req: NextRequest) {
  return withBaselineSecurityHeaders(withPaymentLaneCsp(req, route(req)));
}

function route(req: NextRequest): NextResponse {
  // Launch console gate first — must be reachable WHILE the site is in maintenance / v2 locked.
  const launch = guardLaunch(req);
  if (launch) return launch;

  // Glass Box gate first — independent of maintenance mode.
  const glassBox = guardGlassBox(req);
  if (glassBox) return glassBox;

  // What If gate first — independent of maintenance mode and protects the proxy cost surface.
  const whatIf = guardWhatIf(req);
  if (whatIf) return whatIf;

  const whatIfRedirect = redirectWhatIfFirstVisit(req);
  if (whatIfRedirect) return whatIfRedirect;

  // Ops dashboard gate — internal-only, independent of maintenance mode.
  const ops = guardOps(req);
  if (ops) return ops;

  // MuMate v2 preview gate — team-only, independent of maintenance mode.
  // 🔴 While this gate is configured, a /v2 request stops here and never reaches the maintenance gate
  // below. That is the state #606 describes. When the gate is removed at launch (#606 B3) this returns
  // null, /v2 falls through to maintenance as that plan requires, and the payment-lane CSP is unaffected
  // because it is now attached in middleware() rather than to this return value.
  const v2 = guardV2(req);
  if (v2) return v2;

  // #606 step 3 — after launch, the root landing sends v1 visitors to /v2. This was done in
  // pages/index.tsx getServerSideProps (keyed on V2_PREVIEW_KEY unset), and that still stands as a
  // backstop. Since be-retirement slice 2a, "/" is also a row of the v1 retirement table, applied below
  // AFTER the maintenance gate (redirectRetiredV1), so "/" still gets the maintenance page while it is on.

  // Maintenance off -> behave normally (normal caching resumes).
  // (While maintenance is on, every gated response below uses the module-level noStore so the
  // CDN never caches the maintenance HTML under "/" and serves it to bypassed devs.)
  if (process.env.MAINTENANCE_MODE !== 'on') return redirectRetiredV1(req) ?? NextResponse.next();

  const { pathname, searchParams } = req.nextUrl;

  // Always allow: the maintenance page itself, a health endpoint, the NextAuth
  // OAuth handshake, and the auth error page.
  //
  // The handshake (/api/auth/csrf | signin | callback | session) MUST run
  // UNGATED so login behaves exactly like live even while maintenance is on.
  // Gating it served NextAuth the maintenance HTML instead of JSON, which broke
  // login for any cold-cookie client (incognito / fresh mobile): the cross-site
  // OAuth callback could arrive without the `mnt_bypass` cookie, get rewritten to
  // /maintenance, and never set a session -> auth/after sees no session ->
  // bounce to /login -> the "เวียนเทียน login" loop. Warm desktops hid this
  // because cached cookies/session skip the cold handshake entirely.
  // This does NOT expose the app: every real page stays gated, so a user who
  // logs in still only sees /maintenance without a valid bypass cookie — only
  // the login handshake is allowed to complete. (#mootech-maint-gate-incognito-login)
  //
  // 🔴 #605/#606 B2 — `/api/cron/` IS IN THIS LIST AND MUST STAY. Both Vercel crons (vercel.json:
  // push-reminders every minute, reconcile-payment every 15) are matched by the matcher at the bottom of
  // this file. Without this line they are rewritten to /maintenance and answer **HTTP 200**, so Vercel's
  // cron log records success while nothing runs. The reconciler is the ONLY thing that recovers a paid
  // charge whose webhook was lost — and the cutover turns maintenance on precisely while the team is
  // making test payments, which is the worst possible window to lose it.
  // This costs no security: pages/api/cron/reconcile-payment.ts:26 refuses any caller without
  // CRON_SECRET, and :10-12 states that secret gate IS the whole security boundary for that endpoint.
  // Prefix, not exact match: there are two cron routes and more may be added; a missing one fails
  // silently and by answering 200, which is the failure mode with no symptom.
  // 🔴 #606 B1 — the Omise webhook MUST be allowed here too, not only inside guardV2 (:252). The launch
  // (#606) DELETES guardV2; once it is gone the webhook falls through to THIS gate, and without this line
  // it is rewritten to /maintenance and answers **HTTP 200** → Omise reads 2xx as "delivered" and never
  // retries → a card was charged and nobody is provisioned, with no failed-delivery queue to notice. The
  // cutover turns maintenance on exactly while the team makes test payments — the worst window to lose it.
  // Exact === (never startsWith), mirroring :252: only this one literal is unauthenticated here; the route
  // itself fails closed on a bad HMAC signature (pages/api/v2/payment/webhook.ts:33), so opening the path
  // costs no security. Kept alongside :252 so the webhook survives BOTH phases (guardV2 active, and removed).
  if (
    pathname === '/maintenance' ||
    pathname === '/api/health' ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/cron/') ||
    pathname === '/api/v2/payment/webhook' ||
    pathname === '/api/v2/payment/webhook-beam' || // Beam Checkout webhook — mirrors the Omise line above
    pathname === '/api/v2/push/fire' || // QStash push delivery — mirrors the guardV2 exemption; signature checked in the route
    pathname === '/auth/error'
  ) {
    return noStore(NextResponse.next());
  }

  const key = process.env.MAINTENANCE_BYPASS_KEY;

  // Dev already holds a valid bypass cookie -> pass through (sees the real site).
  if (key && req.cookies.get(BYPASS_COOKIE)?.value === key) {
    return redirectRetiredV1(req) ?? noStore(NextResponse.next());
  }

  // Dev opens the secret link `?bypass=<key>` -> set cookie, redirect to clean URL, pass through.
  if (key && searchParams.get('bypass') === key) {
    const url = req.nextUrl.clone();
    url.searchParams.delete('bypass');
    const res = NextResponse.redirect(url);
    res.cookies.set(BYPASS_COOKIE, key, {
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
      maxAge: 60 * 60 * 24, // 24h
    });
    return noStore(res);
  }

  // Everyone else -> the maintenance page (URL stays the same; content is replaced).
  return noStore(NextResponse.rewrite(new URL('/maintenance', req.url)));
}

export const config = {
  // Gate pages + API (so NextAuth is also behind the gate for non-dev),
  // but never gate static assets / Next internals.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|images|mascot|.*\\.(?:svg|png|jpg|jpeg|gif|ico|webp|css|js)).*)',
  ],
};
