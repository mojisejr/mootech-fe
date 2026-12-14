// features/v2-friends/components/FriendFortuneScreen.tsx — จอ "ดูดวงเพื่อน" (/v2/friends/[id] · ประชุม 24 พ.ย. ข้อ 2)
//
// ลำดับของจอ = กติกาของเงิน:
//   1) ถามราคาก่อน (GET /api/v2/friends/reading) — ยังไม่คำนวณ ยังไม่หักชี แค่เปิดหน้าไม่มีค่าใช้จ่าย
//   2) ผู้ใช้กด "ดูดวง" (ถ้าเป็นราคา 30 ชี ต้องยืนยันผ่าน SpendConfirmSheet ก่อน)
//   3) POST /api/v2/friends/reading → server คำนวณก่อน แล้วค่อยเปิดเพื่อนคนนี้ (สิทธิ์ฟรี/หัก 30 ชีครั้งเดียว) → ส่งดวง
//      402 → ชีตชีไม่พอ (ยอดจากกระเป๋าจริง) · 409 → ถามราคาใหม่ · 502/503 → บอกว่าไม่สำเร็จ "ไม่มีการหักชี" + ลองใหม่
// slice 20 (เจ้าของ 2026-12-02): จ่ายครั้งเดียวต่อเพื่อน แล้วดูซ้ำฟรี · Free 0 / Plus 3 / Pro 10 คนฟรี · คู่ชวนกันเข้าแอปฟรี
//   เพื่อนในแอปไม่เห็นผังดวง ปีเกิด เวลาเกิดของกัน — server ไม่ส่งมา จอจึงแสดงแค่ธาตุ วันเดือนเกิด และใจความดวง
//   สวิตช์ปิด (available=false) → แสดงตัวเพื่อนกับดวงคู่ ไม่มีปุ่มดูดวง
// เนื้อหาทุกบรรทัดมาจาก engine — จอนี้ไม่แต่งเนื้อหาเอง
// slice 36 (เจ้าของ 2026-12-14, Figma friends-02-detail 55726:2066): หน้าตาเดียวกับดวงฉัน — การ์ดน้ำเงิน (ตัวละคร สกิล 4 ด้าน)
//   → ความเข้ากัน → ดวงคู่ → ทำนายพื้นฐาน → ชวนเพื่อน → ลบเพื่อน → ส่งดวงคู่. ก่อนเปิดดู = design C: การ์ดปลดล็อกในการ์ดน้ำเงิน
//   + รายการว่าดวงเต็มมีอะไร (ไม่มีเนื้อดวงหรือคะแนนสกิลบนเครื่องก่อนเปิด). ไม่มีตารางเสาตาม Figma
import Head from "next/head"
import Link from "next/link"
import { useRouter } from "next/router"
import { useCallback, useEffect, useState } from "react"

import { Menubar } from "@/features/v2-shell/components/Menubar"
import { KitButton, SheetShell, SkyHeader, SkyScreen } from "@/features/v2-profile/components/kit"
import { TopBarBell } from "@/features/v2-shell/components/TopBarBell"
import { TopBarAvatar } from "@/features/v2-shell/components/TopBarAvatar"
import { matchPill, parseMatches, type FriendMatchView } from "../friend-match"
import { InsufficientQiSheet } from "@/features/v2-qi/components/QiSpendSheets"
import type { QiSpendLine } from "@/features/v2-qi/qi-model"
import type { ChartPayload } from "@/lib/chart/engine-chart"
import { shareAsInvite } from "@/lib/v2/share-invite"
import { EL_TH_TO_EN, ELEMENT_CAREERS, ELEMENT_MASCOT, polarityOf, summarizeCautions } from "@/features/v2-destiny/destiny-parts"
import { FriendHero, FriendPredictionCard, MatchCard, PairCard, UnlockList, type FriendSkillScores } from "./FriendDestinyParts"
import { FRIEND_READING_CODE, FRIEND_READING_QI, type AllowanceTier, type ReadingBasis } from "../reading-policy"
import { track } from "@/lib/analytics/track"
import { Portal } from "./Portal"
import { FRIENDS_COMPAT_HREF } from "./FriendsListScreen"

export const FRIENDS_LIST_HREF = "/v2/friends"

export type FriendAllowance = { used: number; max: number; tier: AllowanceTier }

export type FriendReadingQuote = {
  friend: { id: string; name: string; pictureUrl: string | null }
  /** เพื่อนในแอป (บัญชีสมาชิก) — ไม่เห็นผังดวง ปีเกิด เวลาเกิด */
  inApp?: boolean
  /** slice 33: false = เพื่อนไม่ได้เปิดให้ดูความเข้ากัน */
  pairOpen?: boolean
  /** false = สวิตช์ปิด: ไม่มีปุ่มดูดวง (plan = null) */
  available?: boolean
  hasBirthTime: boolean | null
  canCompute: boolean
  plan: { basis: ReadingBasis; priceQi: number; includedUsedAfter: number } | null
  balance: number | null
  allowance: FriendAllowance | null
}

type Luck = { label?: string | null; text?: string | null } | null
export type FriendReadingResult = {
  ok: true
  inApp?: boolean
  friend: { id: string; name: string; pictureUrl: string | null }
  /** เพื่อนที่กรอกเอง: date + hasBirthTime · เพื่อนในแอป: dayMonth เท่านั้น */
  birth: { date?: string; hasBirthTime?: boolean; dayMonth?: string }
  /** เพื่อนในแอปไม่มี chart/pillars — มีแค่ธาตุ */
  chart?: ChartPayload
  pillars?: { year: FriendPillar | null; month: FriendPillar | null; day: FriendPillar | null; hour: FriendPillar | null }
  element?: string | null
  reading: { prediction?: { personality?: string | null; habit?: string | null; love?: string | null; work?: string | null } | null; cautions?: string[] | null; deity?: string | null; luck?: { year?: Luck; month?: Luck } | null } | null
  /** slice 36: domain-power scores (numbers only) · element-summary tagline · career-finance's element for อาชีพเด่น */
  skills?: FriendSkillScores | null
  tagline?: string | null
  careerElement?: string | null
  charge: { basis: ReadingBasis; qi: number }
  balance: number | null
  allowance: FriendAllowance | null
}
type FriendPillar = { stem: string; branch: string; stemElement: string; branchElement: string }

/** รายการในชีตยืนยัน/ชีตชีไม่พอ — ค่าเดียวกับ reading-policy (ราคา 30 ชี) ไม่ไปอ่าน catalog ของ engine ให้ลำดับ deploy มาขัด */
export const FRIEND_READING_LINE: QiSpendLine = {
  code: FRIEND_READING_CODE,
  qi: FRIEND_READING_QI,
  grant: { type: "credit", kind: "card_use", credits: 0 },
  title: "ดูดวงเพื่อน",
  note: "เปิดดูดวงของเพื่อน 1 คน จ่ายครั้งเดียว แล้วดูซ้ำได้ฟรี",
}

const qiText = (n: number) => n.toLocaleString("th-TH")

const TIER_LABEL: Record<AllowanceTier, string> = { FREE: "Free", PLUS: "Plus", PRO: "Pro" }

/** ป้ายบอกราคาของการดู "ครั้งนี้" */
export function priceText(q: Pick<FriendReadingQuote, "plan" | "balance" | "allowance">): string {
  const { plan, balance, allowance } = q
  if (!plan) return ""
  if (plan.basis === "referral") return "เพื่อนที่ชวนกันเข้าแอป ดูดวงกันได้ฟรี ไม่หักชี"
  if (plan.basis === "unlocked") return "คุณเปิดดูดวงเพื่อนคนนี้แล้ว ดูซ้ำได้ฟรี"
  if (plan.basis === "included") {
    const max = allowance?.max ?? 0
    return `สิทธิ์สมาชิก ${allowance ? TIER_LABEL[allowance.tier] : ""} ดูดวงเพื่อนฟรี ${max} คน (ใช้ไป ${allowance?.used ?? 0}/${max} คน)`
  }
  return `จ่าย ${qiText(plan.priceQi)} QI ครั้งเดียว แล้วดูเพื่อนคนนี้ซ้ำได้ฟรี${balance !== null ? ` · คงเหลือ ${qiText(balance)} QI` : ""}`
}

/** ข้อความหลังดวงออก: จ่ายอะไรไป — บอกตามที่ server ตอบ ไม่เดา */
export function chargeText(c: FriendReadingResult["charge"], balance: number | null, allowance: FriendAllowance | null = null): string {
  if (c.basis === "qi") return `หัก ${qiText(c.qi)} QI · ครั้งต่อไปดูเพื่อนคนนี้ฟรี${balance !== null ? ` · คงเหลือ ${qiText(balance)} QI` : ""}`
  if (c.basis === "included") {
    return `ใช้สิทธิ์สมาชิก ${allowance ? TIER_LABEL[allowance.tier] : ""} (${allowance?.used ?? 0}/${allowance?.max ?? 0} คน) — ไม่หักชี`
  }
  if (c.basis === "referral") return "เพื่อนที่ชวนกันเข้าแอป — ไม่หักชี"
  return "ดูซ้ำฟรี — ไม่หักชี"
}

export function FriendFortuneScreen({ friendId }: { friendId: string }) {
  const [quote, setQuote] = useState<FriendReadingQuote | null>(null)
  const [quoteStatus, setQuoteStatus] = useState<number | null>(null) // HTTP ของใบเสนอราคาเมื่อล้ม
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<FriendReadingResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [readError, setReadError] = useState<{ kind: "failed" | "notFound" | "notReady" } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [insufficient, setInsufficient] = useState<number | null>(null) // ยอดชีจริงตอนไม่พอ (null = ปิดชีต) — เก็บยอดแยก

  useEffect(() => {
    let alive = true
    setQuote(null)
    setQuoteStatus(null)
    void (async () => {
      try {
        const r = await fetch(`/api/v2/friends/reading?id=${encodeURIComponent(friendId)}`)
        const j = (await r.json().catch(() => null)) as Partial<FriendReadingQuote> | null
        if (!alive) return
        if (!r.ok || !j?.friend || (j.available !== false && !j.plan)) {
          setQuoteStatus(r.status || 500)
          return
        }
        setQuote(j as FriendReadingQuote)
      } catch {
        if (alive) setQuoteStatus(500)
      }
    })()
    return () => {
      alive = false
    }
  }, [friendId, attempt])

  const read = useCallback(async () => {
    setBusy(true)
    setReadError(null)
    try {
      const r = await fetch("/api/v2/friends/reading", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // slice 31: the price this screen showed. The server charges no more than this; if its plan has moved on
        // (another tab used the last free reading) it answers plan_changed and the screen asks again
        body: JSON.stringify({ id: friendId, priceQi: quote?.plan?.priceQi ?? 0 }),
      })
      const j = (await r.json().catch(() => null)) as (Partial<FriendReadingResult> & { balance?: unknown }) | null
      if (r.status === 402) {
        setInsufficient(typeof j?.balance === "number" ? j.balance : 0)
        return
      }
      if (r.status === 404) {
        setReadError({ kind: "notFound" })
        return
      }
      if (r.status === 409 && (j as { code?: unknown } | null)?.code === "plan_changed") {
        // สิทธิ์ฟรีหมดระหว่างทาง — ถามราคาใหม่ ให้ผู้ใช้เห็นราคาก่อนจ่าย
        setConfirming(false)
        setAttempt((a) => a + 1)
        return
      }
      if (r.status === 503) {
        setReadError({ kind: "notReady" })
        return
      }
      if (!r.ok || !j?.ok || !j.reading || (!j.inApp && !j.chart)) {
        setReadError({ kind: "failed" })
        return
      }
      setResult(j as FriendReadingResult)
      setConfirming(false)
      // slice 28 (GA): เปิดดูดวงเพื่อนสำเร็จ — ใช้สิทธิ์แบบไหน และเป็นเพื่อนในแอปหรือที่กรอกเอง (ไม่มีชื่อ/วันเกิด/ไอดี)
      const basis = (j as FriendReadingResult).charge?.basis
      if (basis) track("friend_reading_open", { basis, friend: j.inApp ? "in_app" : "typed" })
    } catch {
      setReadError({ kind: "failed" })
    } finally {
      setBusy(false)
    }
  }, [friendId, quote])

  const onPrimary = () => {
    if (!quote?.plan || busy) return
    if (quote.plan.basis === "qi") {
      // รู้ยอดและรู้ว่าไม่พอ → เปิดชีตชีไม่พอเลย ไม่ต้องให้ engine คำนวณฟรี (ไม่รู้ยอด → ให้ยืนยันก่อนแล้ว server ตัดสิน)
      if (quote.balance !== null && quote.balance < quote.plan.priceQi) setInsufficient(quote.balance)
      else setConfirming(true)
      return
    }
    void read()
  }

  const router = useRouter()
  // slice 19/36: the newest love reading run on this friend → "ความเข้ากันกับคุณ N%" and, before opening, their element
  const [match, setMatch] = useState<FriendMatchView | null>(null)
  useEffect(() => {
    let alive = true
    void fetch("/api/v2/friends/match").then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (alive) setMatch(parseMatches(j).get(friendId) ?? null)
    }).catch(() => undefined)
    return () => { alive = false }
  }, [friendId])
  const [removing, setRemoving] = useState(false)
  const [removeBusy, setRemoveBusy] = useState(false)
  const [removeError, setRemoveError] = useState(false)
  const [shareNote, setShareNote] = useState<string | null>(null)

  const removeFriend = async () => {
    setRemoveBusy(true)
    setRemoveError(false)
    try {
      const r = await fetch(`/api/member-with-friend?id=${encodeURIComponent(friendId)}`, { method: "DELETE" })
      if (!r.ok) throw new Error(String(r.status))
      void router.push(FRIENDS_LIST_HREF)
    } catch {
      setRemoveError(true)
    } finally {
      setRemoveBusy(false)
    }
  }
  const sharePair = async () => {
    setShareNote(null)
    const r = await shareAsInvite({ title: "ดูดวงคู่กันใน Mumate", text: `มาดูดวงคู่กันใน Mumate ว่าเราเข้ากันแค่ไหน` })
    if (r === "copied") setShareNote("คัดลอกลิงก์แล้ว ส่งให้เพื่อนได้เลย")
    else if (r === "failed") setShareNote("แชร์ไม่สำเร็จ ลองใหม่อีกครั้ง")
  }

  const friend = result?.friend ?? quote?.friend ?? { id: friendId, name: "เพื่อน", pictureUrl: null }
  const name = friend.name || "เพื่อน"
  const first = name.trim().split(/\s+/)[0] || name
  const inApp = result?.inApp ?? quote?.inApp ?? false
  const pill = matchPill(match)

  // the blue card: after opening from what the server sent; before, only what the friends list already shows
  const day = !result?.inApp ? result?.pillars?.day ?? null : null
  const elementTh = result ? (result.inApp ? result.element ?? null : day?.stemElement ?? null) : match?.elementTh ?? null
  const elementKey = elementTh ? EL_TH_TO_EN[elementTh] ?? "" : ""
  // a friend you typed: their own character from the day pillar, as ดวงฉัน draws it. An in-app friend never sees
  // the chart, so the picture is their element's only — never the pillar.
  const mascotSrc = day ? `/api/bazi-mascot?ganzhi=${encodeURIComponent(`${day.stem}${day.branch}`)}` : elementKey ? ELEMENT_MASCOT[elementKey] ?? null : null
  const elementIcons = result && !result.inApp ? chartElements(result) : []
  const title = `คุณ${first}${elementTh ? ` · ธาตุ${elementTh}${day ? polarityOf(day.stem) : ""}` : ""}`
  const occupations = result?.careerElement ? ELEMENT_CAREERS[EL_TH_TO_EN[result.careerElement] ?? ""] ?? [] : []
  const cautions = Array.isArray(result?.reading?.cautions) ? summarizeCautions(result.reading.cautions) : []
  const showPair = !!quote && quote.pairOpen !== false

  return (
    <SkyScreen menubar={<Menubar />}>
      <Head><title>ดูดวงเพื่อน · MuMate</title></Head>
      <SkyHeader title={`ดวงของ${first}`} backHref={FRIENDS_LIST_HREF} testId="friend-fortune"
        right={<span className="flex items-center gap-2"><TopBarBell variant="solid" href="/v2/notifications" /><TopBarAvatar variant="sapphire" href="/v2/account" pictureUrl={null} /></span>} />

      {/* ใบเสนอราคายังโหลด */}
      {!quote && quoteStatus === null && (
        <div className="mt-3" data-testid="friend-fortune-loading">
          <div className="h-[420px] w-full animate-pulse rounded-[22px] bg-v3-sapphire/20" />
        </div>
      )}

      {quoteStatus !== null && !result && (
        <div className="v3-shadow-card mt-3 rounded-[24px] bg-white p-6 text-center" data-testid="friend-fortune-quote-error" data-status={quoteStatus}>
          <p className="text-[15px] font-bold text-v3-navy">
            {quoteStatus === 403 ? "เพื่อนคนนี้ตั้งค่าเป็นส่วนตัว" : quoteStatus === 404 ? "ไม่พบเพื่อนคนนี้ในรายชื่อของคุณ" : quoteStatus === 503 ? "ฟีเจอร์นี้ยังเปิดให้ใช้ไม่ได้ในตอนนี้" : "โหลดข้อมูลไม่สำเร็จ"}
          </p>
          <p className="mt-1 text-[12px] leading-[18px] text-v3-text-body">
            {quoteStatus === 403 ? "เพื่อนที่ตั้งค่าเป็นส่วนตัว จะไม่แสดงธาตุและดวงให้คุณเห็น" : quoteStatus === 404 ? "เพื่อนอาจถูกลบไปแล้ว หรือไม่ใช่เพื่อนในรายชื่อของคุณ" : "ยังไม่มีการหักชี ลองใหม่ได้"}
          </p>
          {quoteStatus === 404 || quoteStatus === 403 ? (
            <Link href={FRIENDS_LIST_HREF} data-testid="friend-fortune-back-list"
              className="mt-4 grid h-11 place-items-center rounded-full bg-v3-sapphire text-sm font-bold text-v3-lime">กลับไปรายชื่อเพื่อน</Link>
          ) : (
            <button type="button" onClick={() => setAttempt((a) => a + 1)} data-testid="friend-fortune-retry"
              className="mt-4 grid h-11 w-full place-items-center rounded-full bg-v3-sapphire text-sm font-bold text-v3-lime">ลองใหม่</button>
          )}
        </div>
      )}

      {(quote || result) && (
        <div className="mt-3 flex flex-col gap-4" data-testid={result ? "friend-fortune-result" : undefined}>
          <FriendHero
            friend={friend}
            mascotSrc={mascotSrc}
            mascotIsIcon={!day}
            elementIcons={elementIcons}
            title={title}
            tagline={result?.tagline ?? null}
            skills={result?.skills ?? null}
            testId={result ? "friend-fortune-hero" : quote?.plan ? "friend-fortune-hero-locked" : "friend-fortune-identity"}
          >
            {/* design C: ตัวเพื่อน + ราคา + ปุ่มดู — ยังไม่มีการคำนวณ/หักชีจนกว่าจะกด */}
            {quote?.plan && !result && (
              <div className="w-full rounded-[18px] bg-white p-4 text-center" data-testid="friend-fortune-gate">
                <p className="text-[17px] font-bold leading-6 text-v3-navy">ดูดวงเต็มของ<span data-testid="friend-fortune-name">{quote.friend.name}</span></p>
                <p className="mt-1 text-[13px] leading-5 text-v3-text-body" data-testid="friend-fortune-price">{priceText(quote)}</p>
                {!quote.inApp && quote.hasBirthTime === false && <p className="mt-1 text-[12px] leading-[18px] text-v3-text-muted">ไม่ทราบเวลาเกิดของเพื่อนคนนี้</p>}
                <button type="button" onClick={onPrimary} disabled={!quote.canCompute || busy} data-testid="friend-fortune-read"
                  className="mt-3 grid h-12 w-full place-items-center rounded-full bg-v3-sapphire text-[15px] font-bold text-v3-lime disabled:bg-v3-disabled-bg disabled:text-v3-text-muted">
                  {busy ? "กำลังคำนวณดวง…" : readLabel(first, quote.plan)}
                </button>
                {!quote.canCompute && (
                  <p className="mt-2 text-[12px] leading-[18px] text-v3-text-muted" data-testid="friend-fortune-no-birth">
                    วันเกิดของเพื่อนคนนี้ยังใช้คำนวณไม่ได้ — แก้ไขได้จากหน้าดูดวงคู่ <Link href={FRIENDS_COMPAT_HREF} className="font-bold text-v3-sapphire">ไปแก้ไข</Link>
                  </p>
                )}
                <p className="mt-3 text-[11px] leading-4 text-v3-text-muted" data-testid="friend-fortune-gate-note">
                  {quote.inApp
                    ? "ดวงคำนวณจากโปรไฟล์ของเพื่อน · ไม่แสดงปีเกิด เวลาเกิด และผังดวงของเพื่อนในแอป"
                    : "ดวงคำนวณจากวันเกิดที่คุณบันทึกไว้ของเพื่อน · จ่ายครั้งเดียวต่อเพื่อนหนึ่งคน ดูซ้ำได้ฟรี"}
                </p>
              </div>
            )}
            {quote && !quote.plan && !result && <span className="sr-only" data-testid="friend-fortune-name">{quote.friend.name}</span>}
          </FriendHero>

          {result?.charge && (
            <p className="text-center text-[12px] font-semibold text-v3-text-body" data-testid="friend-fortune-charge">{chargeText(result.charge, result.balance, result.allowance)}</p>
          )}

          {busy && (
            <div className="v3-shadow-card rounded-[24px] bg-white p-6 text-center" data-testid="friend-fortune-computing" role="status">
              <div className="mx-auto size-9 animate-spin rounded-full border-[3px] border-v3-sky-tint border-t-v3-sapphire" />
              <p className="mt-3 text-[14px] font-bold text-v3-navy">กำลังคำนวณดวงของ{name}…</p>
              <p className="mt-1 text-[12px] leading-[18px] text-v3-text-body">ใช้เวลาสักครู่ ชีจะถูกหักเมื่อดวงออกมาแล้วเท่านั้น</p>
            </div>
          )}

          {readError && !busy && !result && (
            <div className="v3-shadow-card rounded-[24px] bg-white p-6 text-center" data-testid="friend-fortune-error">
              <p className="text-[15px] font-bold text-v3-navy">
                {readError.kind === "notFound" ? "ไม่พบเพื่อนคนนี้ในรายชื่อของคุณ" : readError.kind === "notReady" ? "ฟีเจอร์นี้ยังเปิดให้ใช้ไม่ได้ในตอนนี้" : "คำนวณดวงไม่สำเร็จ"}
              </p>
              <p className="mt-1 text-[12px] leading-[18px] text-v3-text-body">ยังไม่มีการหักชี — ลองใหม่ได้</p>
              {readError.kind !== "notFound" && (
                <button type="button" onClick={() => void read()} data-testid="friend-fortune-error-retry"
                  className="mt-4 grid h-11 w-full place-items-center rounded-full bg-v3-sapphire text-sm font-bold text-v3-lime">ลองใหม่</button>
              )}
            </div>
          )}

          {/* slice 19 — Figma: the match card and the pair readings (a friend who closed their match: neither) */}
          {showPair && pill && match?.percent != null && <MatchCard percent={match.percent} ink={pill.ink} />}
          {showPair && <PairCard friendId={friendId} first={first} />}

          {result && <FriendPredictionCard prediction={result.reading?.prediction} occupations={occupations} cautions={cautions} />}
          {quote?.plan && !result && <UnlockList first={first} />}
          {result && (
            <p className="px-1 text-center text-[11px] leading-4 text-v3-text-muted">
              {inApp ? "ดวงนี้คำนวณจากโปรไฟล์ของเพื่อน ใช้เป็นแนวทางเท่านั้น" : "ดวงนี้คำนวณจากข้อมูลวันเกิดที่คุณกรอกไว้ ใช้เป็นแนวทางเท่านั้น"}
            </p>
          )}

          {quote && (
            <>
              <Link href="/v2/qi/referral" data-testid="friend-pair-invite" className="flex items-center gap-3 rounded-[18px] bg-[#EAF3FF] p-4">
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-bold text-[#1455A4]">ชวนเพื่อนมาดูดวง รับคนละ 50 QI</span>
                  <span className="block text-[12px] text-[#5A6673]">เพื่อนที่สมัครใหม่รับ 30 QI ใช้ดูดวงได้ทันที</span>
                </span>
                <span aria-hidden className="text-[16px] font-bold text-[#1455A4]">›</span>
              </Link>
              <button type="button" onClick={() => setRemoving(true)} data-testid="friend-fortune-remove"
                className="mx-auto py-2 text-[14px] font-bold text-v3-error">ลบออกจากรายชื่อเพื่อน</button>
              <button type="button" onClick={() => void sharePair()} data-testid="friend-fortune-share"
                className="grid h-12 w-full place-items-center rounded-full bg-v3-sapphire text-[15px] font-bold text-v3-lime">ส่งดวงคู่ให้คุณ{first}ดู</button>
              {shareNote && <p className="text-center text-[12px] text-v3-text-body" data-testid="friend-fortune-share-note">{shareNote}</p>}
            </>
          )}
        </div>
      )}

      {/* ชีตยืนยันราคา / ชีตชีไม่พอ / ยืนยันลบ — ผ่าน Portal เพราะจอนี้มีแถบเมนูล่าง (ดูหมายเหตุใน Portal.tsx) */}
      <Portal>
        {quote?.plan && confirming && (
          <ReadingConfirmSheet
            friendName={quote.friend.name}
            priceQi={quote.plan.priceQi}
            balance={quote.balance}
            busy={busy}
            onClose={() => setConfirming(false)}
            onConfirm={() => void read()}
          />
        )}
        {quote?.plan && insufficient !== null && (
          <InsufficientQiSheet line={FRIEND_READING_LINE} balance={insufficient} onClose={() => setInsufficient(null)} />
        )}
        {removing && (
          <SheetShell label="ลบเพื่อน" onClose={() => !removeBusy && setRemoving(false)}>
            <h2 className="text-center text-[18px] font-bold leading-7 text-v3-navy" data-testid="friend-fortune-remove-title">ลบ{name}ออกจากรายชื่อเพื่อน?</h2>
            <p className="mt-1 text-center text-[13px] leading-5 text-v3-text-body">ดวงที่เปิดดูไว้จะหายไปจากรายชื่อของคุณ</p>
            <p className="text-center text-[13px] leading-5 text-v3-text-body" data-testid="friend-fortune-remove-no-refund">สิทธิ์ดูฟรีที่ใช้ไปแล้วจะไม่คืน</p>
            {removeError && <p className="mt-3 text-center text-[12px] font-bold text-v3-error">ลบไม่สำเร็จ ลองใหม่อีกครั้ง</p>}
            <div className="mt-4 flex flex-col gap-2">
              <KitButton onClick={() => void removeFriend()} disabled={removeBusy} testId="friend-fortune-remove-confirm">{removeBusy ? "กำลังลบ…" : "ลบเพื่อน"}</KitButton>
              <KitButton variant="outline" onClick={() => setRemoving(false)} testId="friend-fortune-remove-cancel">ยกเลิก</KitButton>
            </div>
          </SheetShell>
        )}
      </Portal>
    </SkyScreen>
  )
}

/** ปุ่มดูดวงบอกราคาของครั้งนี้ในตัว */
function readLabel(first: string, plan: NonNullable<FriendReadingQuote["plan"]>): string {
  if (plan.basis === "qi") return `ดูดวงของ${first} · ${qiText(plan.priceQi)} QI`
  if (plan.basis === "unlocked") return `ดูดวงของ${first}`
  return `ดูดวงของ${first} · ฟรี`
}

const CHART_ELEMENT_ORDER = ["wood", "metal", "fire", "earth", "water"]
/** ธาตุที่มีในเสาของเพื่อนที่กรอกเอง (ไอคอนรอบตัวละครแบบดวงฉัน) · ไม่ทราบเวลาเกิด = ไม่นับเสาชั่วโมง */
function chartElements(r: FriendReadingResult): Array<{ key: string; src: string; label: string }> {
  const ps = [r.pillars?.year, r.pillars?.month, r.pillars?.day, r.birth.hasBirthTime ? r.pillars?.hour : null]
  const have = new Set(ps.flatMap((p) => (p ? [EL_TH_TO_EN[p.stemElement], EL_TH_TO_EN[p.branchElement]] : [])).filter(Boolean))
  return CHART_ELEMENT_ORDER.filter((k) => have.has(k)).map((k) => ({ key: k, src: ELEMENT_MASCOT[k], label: `ธาตุ${Object.keys(EL_TH_TO_EN).find((th) => EL_TH_TO_EN[th] === k) ?? ""}` }))
}

/** ชีตยืนยันก่อนใช้ชี — หน้าตาเดียวกับ SpendConfirmSheet ของศูนย์ QI แต่ "ยืนยัน" ไม่หักชีเอง:
 *  มันส่งต่อไป POST /api/v2/friends/reading ซึ่งคำนวณก่อนแล้วค่อยหักในคำขอเดียว (ใช้ชีตเดิมไม่ได้เพราะเขายิง
 *  /api/qi-spend เองทันที = หักชีก่อนรู้ว่าดวงจะออกหรือไม่) */
function ReadingConfirmSheet({ friendName, priceQi, balance, busy, onClose, onConfirm }: {
  friendName: string
  priceQi: number
  balance: number | null
  busy: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  const short = balance !== null ? Math.max(0, priceQi - balance) : 0
  const after = balance !== null ? Math.max(0, balance - priceQi) : null
  return (
    <SheetShell label="ยืนยันการใช้ QI" onClose={() => !busy && onClose()}>
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 className="text-[18px] font-bold leading-7 text-v3-navy" data-testid="friend-fortune-confirm-title">ดูดวงของ{friendName}</h2>
        <p className="max-w-xs text-[13px] leading-5 text-v3-text-body">จ่าย {qiText(priceQi)} QI ครั้งเดียว แล้วดูดวงเพื่อนคนนี้ซ้ำได้ฟรี</p>
      </div>
      <dl className="mt-4 flex flex-col gap-3 rounded-[16px] bg-v3-blush-tint px-4 py-4 text-[14px]" data-testid="friend-fortune-confirm-breakdown">
        <div className="flex items-center justify-between">
          <dt className="text-v3-text-body">ยอดปัจจุบัน</dt>
          <dd className="font-black text-v3-navy">{balance !== null ? `${qiText(balance)} QI` : "—"}</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-v3-text-body">ค่าบริการครั้งนี้</dt>
          <dd className="font-black text-v3-qi-spend" data-testid="friend-fortune-confirm-price">−{qiText(priceQi)} QI</dd>
        </div>
        <div className="flex items-center justify-between border-t border-black/5 pt-3">
          <dt className="text-v3-text-body">ยอดหลังหัก</dt>
          <dd className="font-black text-v3-navy">{after !== null ? `${qiText(after)} QI` : "—"}</dd>
        </div>
      </dl>
      {short > 0 && <p className="mt-3 text-center text-[12px] font-bold text-v3-error" data-testid="friend-fortune-confirm-short">ชีไม่พอ — ขาดอีก {qiText(short)} QI</p>}
      <div className="mt-4 flex flex-col gap-2">
        <KitButton onClick={onConfirm} disabled={busy || short > 0} testId="friend-fortune-confirm">
          {busy ? "กำลังคำนวณ..." : `ยืนยัน ใช้ ${qiText(priceQi)} QI`}
        </KitButton>
        <KitButton variant="outline" onClick={onClose} testId="friend-fortune-confirm-cancel">ยกเลิก</KitButton>
      </div>
      <p className="mt-3 text-center text-[11px] leading-4 text-v3-text-muted">ระบบจะหัก QI เมื่อดวงคำนวณเสร็จแล้วเท่านั้น ถ้าคำนวณไม่สำเร็จจะไม่หักชี</p>
    </SheetShell>
  )
}

export default FriendFortuneScreen
