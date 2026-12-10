// features/v2-chat/components/ChatScreen.tsx — จอ "Mate AI" (/v2/chat).
//
// Design: Figma "Mumate app_ final" → page "- Mumate AI" → frame `mumate-ai-chat` (node 55271-8612,
// 393×852, r40, fill: linear gradient + BG01/BG04 clouds + #F6ECF0). Element list captured off the
// node 2026-09-02:
//   header  : ← back · "Mate AI" (black) · green dot-pill "ทำงานอยู่" · ⚙ gear (right)
//   mascot  : 01.webp (the red-robed dragon holding the phone) floating on clouds
//   link    : teal underlined line under the mascot — toggles the full question list
//   greeting: white AI bubble, Miu-persona copy 💜
//   chips   : 3 starter chips, then the canonical SUGGESTED_QUESTIONS minus asked ones
//   composer: 🎤 mic (Web Speech th-TH) · rounded input "พิมพ์ถามมา..." · sapphire send circle
//   legal   : 2-line disclaimer — entertainment only, not medical advice
//
// figma-copy (ตรวจแล้ว 2026-09-02): ค้น "มิวมาแล้ว"/"ดวงวันนี้" แบบ All pages ทั้งไฟล์ final และ
// V3 — greeting/chips ไม่มีอยู่เป็น text layer ใน design (ถูก outline เป็นเวกเตอร์) จึงคง
// best-effort transcription ด้านล่างไว้ รอ designer ยืนยันสตริงจริง (ประเด็นเดียวกับป้ายธาตุ
// ใน duang-chan-spec.md)
import Link from "next/link"
import { goBack as leaveBack } from "@/features/v2-shell/go-back"
import Image from "next/image"
import { useRouter } from "next/router"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

// สถานะโควตาแชท (จาก /api/chat/quota) — บอกว่าคุยจากอะไร/เหลือกี่/ชี่เท่าไร
type ChatQuota = {
  qi: number | null
  unlimited: boolean
  nextSource: "free" | "credit" | "qi" | null
  cost: number
  freeRemaining: number
  affordable: boolean
}
function quotaSourceText(q: ChatQuota): string {
  if (q.unlimited) return "แชทไม่จำกัด (สมาชิก)"
  if (!q.affordable) return "Qi ไม่พอ — ถามต่อไม่ได้"
  if (q.nextSource === "free") return `ฟรีวันนี้เหลือ ${q.freeRemaining} ครั้ง`
  if (q.nextSource === "credit") return "ใช้เครดิตแชท (ฟรีวันนี้หมดแล้ว)"
  if (q.nextSource === "qi") return `ถามต่อหัก ${q.cost} Qi/ครั้ง (ฟรีวันนี้หมดแล้ว)`
  return ""
}
import { useBaziChatStream } from "../useBaziChatStream"
import { useCanvasColor, useVisibleArea } from "../visible-area"

const CHAT_CANVAS = "#F6ECF0" // = พื้นล่างสุดของ background จอแชท (Figma mumate-ai-chat)
import { isGoodDayQuestion, parseThaiDates, shortThaiDate } from "../good-day-dates"
import { SUGGESTED_QUESTIONS, SUGGESTED_QUESTION_ITEMS } from "@/constants/suggested-questions"
import { thaiBreakable } from "@/lib/th/thai-breakable"
import { AnswerBody } from "./AnswerCard"

// เพอร์โซนา 2 แบบ (เสี่ยวมู่ ชาย / เสี่ยวมี่ หญิง) × 4 ท่าตามอารมณ์คำตอบ
type PersonaKey = "mu" | "mi"
type Mood = "greet" | "happy" | "think" | "special"
const PERSONA_KEY = "mumate-chat-persona"
const P = (k: PersonaKey) => `/images/v2/mascot/personas/${k}`
const PERSONAS: Record<PersonaKey, { name: string; greeting: string; poses: Record<Mood, string> }> = {
  mu: {
    name: "เสี่ยวมู่",
    greeting: "สวัสดีครับ~ เสี่ยวมู่มาแล้วครับ ผมอ่านดวงของคุณมาเรียบร้อย มีอะไรสงสัยถามมาได้เลยครับ 💙",
    // special = ยิ้มขยิบตา (approve/อบอุ่น)
    poses: { greet: `${P("mu")}/greet.png`, happy: `${P("mu")}/happy.png`, think: `${P("mu")}/think.png`, special: `${P("mu")}/special.png` },
  },
  mi: {
    name: "เสี่ยวมี่",
    greeting: "สวัสดีค่ะ~ เสี่ยวมี่มาแล้วค่ะ มี่อ่านดวงของคุณมาแล้วนะคะ มีอะไรสงสัยบอกมี่ได้เลยค่ะ 💜",
    // special = ทำมือหัวใจ (เรื่องรัก)
    poses: { greet: `${P("mi")}/greet.png`, happy: `${P("mi")}/happy.png`, think: `${P("mi")}/think.png`, special: `${P("mi")}/love.png` },
  },
}

// แชทตั้งเตือนจากวันมงคล (ซินแสนุ้ย 2026-09-14): ถ้าเป็นคำถาม "วันไหนดี" และคำตอบมีวันจริง → ขึ้นปุ่ม 🔔
// ต่อวัน กดไปหน้ารายละเอียดวันนั้นเพื่อตั้งเตือน (ใช้ SaveSheet เดิม). answer = คำตอบเสี่ยวมู่, question = คำถามผู้ใช้ก่อนหน้า
function GoodDayReminders({ answer, question }: { answer: string; question: string }) {
  if (!isGoodDayQuestion(question)) return null
  const dates = parseThaiDates(answer)
  if (dates.length === 0) return null
  return (
    <div data-testid="chat-good-day-reminders" className="rounded-[16px] border border-v3-sapphire/25 bg-v3-sapphire/[0.05] px-3.5 py-3">
      <p className="text-[12px] font-bold text-v3-sapphire">🔔 ตั้งเตือนวันมงคลที่แนะนำ</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {dates.map((iso) => (
          <Link
            key={iso}
            href={`/v2/calendar/${iso}`}
            className="flex items-center gap-1 rounded-full border border-v3-sapphire/40 bg-white px-2.5 py-1 text-[12px] font-bold text-v3-sapphire"
          >
            <span aria-hidden>🔔</span>
            {shortThaiDate(iso)}
          </Link>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] leading-4 text-v3-text-muted">แตะวันเพื่อไปเลือกยามและตั้งแจ้งเตือน</p>
    </div>
  )
}

// เดาอารมณ์จากบริบทคำถาม+คำตอบ → เลือกท่ามาสคอต
function classifyMood(text: string): Mood {
  const t = text.toLowerCase()
  if (/รัก|คู่ครอง|แฟน|สมพงศ์|ความรัก|หัวใจ|คนรู้ใจ|เนื้อคู่|ครอบครัว/.test(t)) return "special"
  if (/ระวัง|ปัญหา|ยาก|เสี่ยง|ระมัดระวัง|พิจารณา|ไม่แน่|อุปสรรค|หนี้|เตือน|วิเคราะห์|ซับซ้อน/.test(t)) return "think"
  return "happy"
}

// figma-copy (ตรวจแล้ว 2026-09-02): ไม่พบเป็น text layer ใน final/V3 — รอ designer ยืนยัน
const STARTER_CHIPS: { label: string; question: string; topicId?: string }[] = [
  { label: "ดวงวันนี้เป็นงัย 🌟", question: "ดวงวันนี้ของฉันเป็นอย่างไรบ้าง?", topicId: "turning_points" },
  { label: "ความสมพงศ์ 💖", question: "เรื่องความรักและคู่ครองที่เหมาะกับฉันเป็นแบบไหน?", topicId: "love_partner" },
  { label: "เลขนำโชครายวัน 🎴", question: "เลขนำโชคของฉันวันนี้คืออะไร?" },
]

const DISCLAIMER_LINES = [
  "การแชทนี้อยู่เพียงเพื่อความบันเทิงเท่านั้น",
  "ไม่สามารถใช้แทนคำแนะนำทางการแพทย์ หรือคำแนะนำทางการเงินได้",
]

// ข้อความ "กำลังจะตอบ" แบบซินแส — สลับไปเรื่อย ๆ ให้รู้ว่ามู่/มี่กำลังทำอะไร (ไม่ใช่แค่จุดเด้งเฉย ๆ)
const TYPING_PHRASES = [
  "กำลังดูจังหวะให้อยู่",
  "ขอเปิดผังดวงแป๊บ",
  "กำลังพลิกดวงให้",
  "ขอตรวจปีจร-เดือนจรก่อน",
  "กำลังจับจุดให้ตรงประเด็น",
]

function TypingDots({ personaName }: { personaName?: string }) {
  const [idx, setIdx] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setIdx((v) => (v + 1) % TYPING_PHRASES.length), 2200)
    return () => clearInterval(id)
  }, [])
  const phrase = personaName ? `${personaName}${TYPING_PHRASES[idx]}` : TYPING_PHRASES[idx]
  return (
    <span className="inline-flex items-center gap-1.5 py-1 text-[13px] text-v3-navy/70" data-testid="chat-typing">
      <span aria-hidden className="text-[15px] leading-none animate-pulse">🔮</span>
      <span className="transition-opacity duration-300">{phrase}</span>
      <span className="inline-flex items-center gap-0.5">
        <span className="h-[5px] w-[5px] animate-bounce rounded-full bg-v3-sapphire/60 [animation-delay:-0.2s]" />
        <span className="h-[5px] w-[5px] animate-bounce rounded-full bg-v3-sapphire/60 [animation-delay:-0.1s]" />
        <span className="h-[5px] w-[5px] animate-bounce rounded-full bg-v3-sapphire/60" />
      </span>
    </span>
  )
}

export function ChatScreen() {
  const [persona, setPersona] = useState<PersonaKey>("mu")
  const router = useRouter()
  // A2: ปุ่มออกจาก chat กลับ "หน้าที่มา" (เช่นเปิด chat จากปฏิทิน → กลับปฏิทิน) ไม่ใช่เด้งหน้าแรกเสมอ.
  // มี history ในแอป → back; เปิด chat ตรง ๆ (ไม่มี history) → fallback /v2.
  const goBack = () => {
    if (!leaveBack("/v2")) void router.push("/v2")
  }
  useEffect(() => {
    try { const v = localStorage.getItem(PERSONA_KEY); if (v === "mi" || v === "mu") setPersona(v) } catch { /* ignore */ }
  }, [])
  const choosePersona = (p: PersonaKey) => {
    setPersona(p)
    try { localStorage.setItem(PERSONA_KEY, p) } catch { /* ignore */ }
    try { window.dispatchEvent(new CustomEvent("mumate-persona-change", { detail: p })) } catch { /* ignore */ }
  }
  const activePersona = PERSONAS[persona]
  const { turns, busy, guard, send } = useBaziChatStream(persona)

  // แถบโควตาแชท: โหลดตอนเข้า + รีเฟรชทุกครั้งที่ถามจบ (busy true→false) เพื่อโชว์ชี่/ฟรีที่หักไปทันที
  const [quota, setQuota] = useState<ChatQuota | null>(null)
  const loadQuota = useCallback(async () => {
    try {
      const r = await fetch("/api/chat/quota")
      if (r.ok) setQuota((await r.json()) as ChatQuota)
    } catch { /* เงียบ — แถบแค่ซ่อน */ }
  }, [])
  useEffect(() => { void loadQuota() }, [loadQuota])
  const prevBusy = useRef(false)
  useEffect(() => {
    const was = prevBusy.current
    prevBusy.current = busy
    // reconcile หลังตอบจบ — หน่วง 1.2s เพราะ engine หักชี่แบบ fire-and-forget "หลัง" ปิดสตรีม
    // (pages/api/chat/bazi.ts) ถ้า fetch เร็วไปจะได้ยอดเก่าแล้วเด้งกลับ; optimistic โชว์ยอดใหม่ไว้แล้ว
    if (was && !busy) {
      const t = setTimeout(() => void loadQuota(), 1200)
      return () => clearTimeout(t)
    }
  }, [busy, loadQuota])
  const [draft, setDraft] = useState("")
  // ท่ามาสคอตตามบริบทคำตอบล่าสุด: ยังไม่คุย=ทักทาย · กำลังคิด=think · ตอบแล้ว=เดาจากเนื้อหา
  const mood: Mood = useMemo(() => {
    if (busy) return "think"
    const lastAi = [...turns].reverse().find((t) => t.role === "assistant" && !t.loading && t.content.trim())
    if (!lastAi) return "greet"
    const lastUser = [...turns].reverse().find((t) => t.role === "user")
    return classifyMood(`${lastUser?.content ?? ""} ${lastAi.content}`)
  }, [turns, busy])
  const mascotSrc = activePersona.poses[mood]
  const [showAllQuestions, setShowAllQuestions] = useState(false)
  const [speechSupported, setSpeechSupported] = useState(false)
  const [voiceHint, setVoiceHint] = useState<string | null>(null)
  const [listening, setListening] = useState(false)
  const recognitionRef = useRef<any>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const asked = useMemo(() => new Set(turns.filter((t) => t.role === "user").map((t) => t.content.trim())), [turns])
  const nextSuggestions = useMemo(
    () => SUGGESTED_QUESTIONS.filter((q) => !asked.has(q)).slice(0, 6),
    [asked],
  )
  const startersUsed = asked.size > 0 || turns.length > 0

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [turns])

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }
    setSpeechSupported(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition))
  }, [])

  useEffect(() => {
    return () => recognitionRef.current?.stop?.()
  }, [])

  const startVoice = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => any
      webkitSpeechRecognition?: new () => any
    }
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
    if (!Ctor) return
    if (listening) {
      recognitionRef.current?.stop?.()
      setListening(false)
      return
    }
    const rec = new Ctor()
    rec.lang = "th-TH"
    // แสดงคำที่พูด "สด" ระหว่างพูด (interim) — ไม่งั้นผู้ใช้พูดแล้วเหมือนกดไม่มีอะไรเกิดขึ้น
    rec.interimResults = true
    rec.maxAlternatives = 1
    rec.onresult = (e: any) => {
      let text = ""
      for (let i = e.resultIndex; i < e.results.length; i++) {
        text += e.results[i][0]?.transcript ?? ""
      }
      if (text.trim()) setDraft(text.trim())
    }
    rec.onend = () => setListening(false)
    rec.onerror = (e: any) => {
      setListening(false)
      // ไม่ได้รับสิทธิ์ไมโครโฟน — ต้องบอกผู้ใช้ ❌ ไม่ใช่เงียบ (ปุ่มกดแล้วไม่ตอบ = สิ่งที่รีโปตกลงว่าไม่เอา)
      if (e?.error === "not-allowed" || e?.error === "service-not-allowed") {
        setVoiceHint("ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน — เปิดสิทธิ์ที่เบราว์เซอร์แล้วลองใหม่")
      }
    }
    recognitionRef.current = rec
    setListening(true)
    rec.start()
  }

  const submit = (override?: string, topicHint?: string) => {
    const msg = (override ?? draft).trim()
    if (!msg || busy) return
    // หักโควตา/เหรียญให้เห็น "ทันที" ตอนกดส่ง (optimistic) — ตรงกับที่ engine หักฝั่งเซิร์ฟเวอร์ระหว่างสตรีม
    // แล้วค่อย sync ยอดจริงเมื่อตอบจบ (busy true→false → loadQuota) เพื่อแก้ให้ตรงเป๊ะ + เปลี่ยนแหล่งถัดไป
    setQuota((q) => {
      if (!q || q.unlimited) return q
      if (q.nextSource === "free" && q.freeRemaining > 0) return { ...q, freeRemaining: q.freeRemaining - 1 }
      if (q.nextSource === "qi" && typeof q.qi === "number") return { ...q, qi: Math.max(0, q.qi - q.cost) }
      return q
    })
    void send(msg, topicHint)
    setDraft("")
    inputRef.current?.focus()
  }

  // #team-mp4 — ⚙ พาไปหน้าตั้งค่า (/v2/settings) แทน double-press ล้างแชท:
  // ล้างแชทเป็นของ in-memory เท่านั้น (unmount = หายอยู่แล้ว) และ "ปุ่มเฟืองต้องไปหน้า setting"
  // ตามที่ทีมรายงาน 2026-09-03

  // #chat-vh (Samsung/Android 2026-09-13) → mumate-chat-keyboard-ios-001 (iPhone 2026-10-03): ตรึงจอไว้กับ
  // "พื้นที่ที่มองเห็น" ทั้ง top และ height. iOS ไม่ยุบหน้าเว็บตอนคีย์บอร์ดเด้ง แต่เลื่อน visual viewport ลงหา input
  // (offsetTop > 0) — ตั้งแค่ height (โค้ดเดิม) จอจึงค้างอยู่บนสุด แล้วเห็นพื้นขาวระหว่างจอกับคีย์บอร์ด.
  // หารด้วย zoom ของขนาดตัวอักษรด้วย — รายละเอียด/ตัวเลขที่วัดจริงอยู่ใน features/v2-chat/visible-area.ts
  const area = useVisibleArea()
  // พื้น canvas ใต้จอ = สีพื้นแชท (กันช่องที่คณิตปิดไม่ได้ เช่น iOS 26 PWA วัดความสูงขาด — WebKit 301108) ไม่ให้เป็นสีขาว
  useCanvasColor(CHAT_CANVAS)

  // #5 (2026-09-13): มาสคอต ย่อ/ขยายได้เอง (กดพับเก็บเพื่ออ่านเต็มจอ) — จำสถานะไว้ใน localStorage
  // slice 22 (owner 2026-12-03): ถ้ายังไม่เคยเลือกเอง มาสคอตเปิดตอนยังไม่มีบทสนทนา แล้วย่อเองเมื่อเริ่มคุย
  // (ให้คำตอบมีที่บนจอเล็ก) — คนที่เคยกดย่อ/ขยายเองแล้วได้ค่าที่เลือกไว้เสมอ
  const [mascotChoice, setMascotChoice] = useState<boolean | null>(null)
  useEffect(() => {
    try {
      const v = window.localStorage.getItem("mumate:chat:mascotOpen")
      if (v === "0" || v === "1") setMascotChoice(v === "1")
    } catch {
      /* localStorage ใช้ไม่ได้ → ตามบทสนทนา */
    }
  }, [])
  const mascotOpen = mascotChoice ?? turns.length === 0
  const toggleMascot = useCallback(() => {
    const next = !mascotOpen
    setMascotChoice(next)
    try { window.localStorage.setItem("mumate:chat:mascotOpen", next ? "1" : "0") } catch { /* ไม่เป็นไร */ }
  }, [mascotOpen])

  return (
    <div
      data-testid="v2-chat-screen"
      className="font-ibm fixed inset-x-0 flex h-[100dvh] w-full flex-col overflow-hidden"
      style={{
        // ตรึงกับพื้นที่ที่มองเห็น (fallback top 0 + 100dvh ก่อนวัดครั้งแรก / เบราว์เซอร์ไม่มี visualViewport)
        position: "fixed",
        top: area ? `${area.top}px` : "0px",
        height: area ? `${area.height}px` : "100dvh",
        // ตามเฟรม Figma: gradient + ภาพ BG01 (ฟ้า-เมฆ) เต็มจอ บนพื้น #F6ECF0
        background:
          "linear-gradient(180deg, rgba(207,230,251,0.42) 0%, rgba(231,233,251,0.18) 34%, rgba(246,231,242,0.22) 62%, rgba(251,236,239,0.4) 100%)," +
          "url('/images/v2/chat/bg-chat.jpg') center/cover no-repeat," +
          "#F6ECF0",
      }}
    >
      {/* header — ← · Mate AI · ●ทำงานอยู่ · ⚙ (บีบคอลัมน์ 430 กลางจอเดียวกับเนื้อหา ตามเฟรมมือถือใน Figma) */}
      <header className="mx-auto flex w-full max-w-[430px] items-center gap-2 px-4 pt-4">
        <button
          type="button"
          onClick={goBack}
          aria-label="ย้อนกลับ"
          data-testid="chat-back"
          className="grid h-9 w-9 flex-none place-items-center rounded-full text-v3-navy hover:bg-white/40"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
            <path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {/* เจ้าของสั่ง 2026-09-08: หัวจอเป็นชื่อแบรนด์ "Mumate Chat" (แทนชื่อเพอร์โซนา เสี่ยวมู่/เสี่ยวมี่ ตามสไลด์ 14 เดิม)
            — ตัวเพอร์โซนาที่เลือกยังโชว์ที่ toggle + มาสคอต + คำทักทายด้านล่างอยู่ */}
        <h1 data-testid="chat-title" className="text-lg font-black leading-6 text-v3-navy">Mumate Chat</h1>
        <span
          data-testid="chat-online"
          className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-[2px] text-[10px] font-medium leading-4 text-emerald-700"
        >
          <span className="h-[6px] w-[6px] rounded-full bg-emerald-500" aria-hidden />
          พร้อมคุย
        </span>
        <div className="grow" />
        <Link
          href="/v2/settings"
          aria-label="ตั้งค่า"
          title="ตั้งค่า"
          data-testid="chat-gear"
          className="grid h-9 w-9 flex-none place-items-center rounded-full text-v3-navy transition hover:bg-white/40"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M12 15.5A3.5 3.5 0 1 0 12 8.5a3.5 3.5 0 0 0 0 7Zm7.4-3.5c0 .5 0 .9-.1 1.3l2 1.6-1.9 3.2-2.4-.9c-.7.5-1.4 1-2.2 1.2l-.4 2.5h-3.8l-.4-2.5c-.8-.3-1.5-.7-2.2-1.2l-2.4.9-1.9-3.2 2-1.6a7 7 0 0 1 0-2.6l-2-1.6L5.6 5.9l2.4.9c.7-.5 1.4-1 2.2-1.2l.4-2.5h3.8l.4 2.5c.8.3 1.5.7 2.2 1.2l2.4-.9 1.9 3.2-2 1.6c.1.4.1.8.1 1.3Z"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
      </header>

      {/* แถบโควตาแชท — ชี่คงเหลือ + คุยจากอะไร (ฟรีรายวัน/เครดิต/หักชี่) ให้ผู้ใช้รู้ว่าหักจากไหน */}
      {quota && (
        <div className="mx-auto mt-2 flex w-full max-w-[430px] items-center gap-2 px-4" data-testid="chat-quota">
          <span className="flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-[3px] text-[11px] font-bold text-v3-navy shadow-[0_1px_4px_rgba(11,48,91,0.10)]">
            <Image src="/images/v2/qi/guide/orb.png" alt="Qi" width={14} height={14} className="inline-block" /> {quota.qi ?? "—"} Qi
          </span>
          <span
            className={
              "rounded-full px-2.5 py-[3px] text-[11px] font-medium shadow-[0_1px_4px_rgba(11,48,91,0.08)] " +
              (quota.unlimited
                ? "bg-emerald-100 text-emerald-700"
                : !quota.affordable
                  ? "bg-rose-100 text-rose-700"
                  : quota.nextSource === "free"
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-amber-100 text-amber-700")
            }
          >
            {quotaSourceText(quota)}
          </span>
          {!quota.unlimited && !quota.affordable && (
            <Link href="/v2/qi/buy" className="ml-auto rounded-full bg-v3-cyan px-3 py-[3px] text-[11px] font-bold text-white">เติม Qi</Link>
          )}
        </div>
      )}

      {/* เลือกคุยกับใคร — เสี่ยวมู่ (ชาย) / เสี่ยวมี่ (หญิง) */}
      <div className="mx-auto mt-2 flex w-full max-w-[430px] items-center gap-2 px-4" data-testid="chat-persona">
        {(["mu", "mi"] as PersonaKey[]).map((k) => {
          const p = PERSONAS[k]
          const on = persona === k
          return (
            <button
              key={k}
              type="button"
              onClick={() => choosePersona(k)}
              data-testid={`chat-persona-${k}`}
              aria-pressed={on}
              className={"flex flex-1 items-center justify-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-bold transition " + (on ? "border-transparent bg-v3-sapphire text-white shadow-[0_2px_8px_rgba(20,85,164,.25)]" : "border-v3-border-card bg-white/70 text-v3-navy")}
            >
              <span className="relative size-6 flex-none overflow-hidden rounded-full bg-white/70">
                <Image src={p.poses.greet} alt="" fill sizes="24px" style={{ objectFit: "contain" }} />
              </span>
              {p.name}
              {on ? <span className="text-[11px]">✓</span> : null}
            </button>
          )
        })}
      </div>

      {/* mascot — ย่อ/ขยายได้เอง (เจ้าของ 2026-09-13): พับเก็บมาสคอตเพื่ออ่านข้อความได้เต็มจอ, กดขยายเพื่อโชว์ */}
      <div className="flex w-full flex-none flex-col items-center gap-1 pt-2">
        {mascotOpen && (
          <span className="v3-float relative block h-[128px] w-[118px]">
            <Image src={mascotSrc} alt={`มาสคอต${activePersona.name}`} fill sizes="140px" style={{ objectFit: "contain" }} priority />
          </span>
        )}
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowAllQuestions((v) => !v)}
            data-testid="chat-capabilities"
            className="text-[12px] font-medium leading-4 text-v3-cyan underline underline-offset-2"
          >
            {showAllQuestions ? "ซ่อนรายการคำถาม" : "คำแนะนำ"}
          </button>
          <button
            type="button"
            onClick={toggleMascot}
            data-testid="chat-mascot-toggle"
            aria-label={mascotOpen ? "ย่อมาสคอต" : "ขยายมาสคอต"}
            aria-expanded={mascotOpen}
            className="flex items-center gap-1 rounded-full bg-white/70 px-2.5 py-[3px] text-[11px] font-medium text-v3-navy v3-shadow-line backdrop-blur"
          >
            {mascotOpen ? "ย่อ" : "ขยาย"}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden className={mascotOpen ? "" : "rotate-180"}>
              <path d="M6 15l6-6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* messages */}
      <div className="min-h-0 w-full flex-1 overflow-y-auto px-4">
        <div className="mx-auto flex w-full max-w-[430px] flex-col gap-4 pb-2 pt-2">
          {/* greeting bubble (Figma copy — see TODO(figma-copy)) */}
          <div data-testid="chat-greeting" className="max-w-[92%] self-start break-keep rounded-[18px] border border-[#D88FA9] bg-white px-4 py-3 text-[14px] leading-[22px] text-v3-navy shadow-[0_2px_8px_rgba(11,48,91,0.12),0_1px_4px_rgba(216,143,169,0.35)]">
            {thaiBreakable(activePersona.greeting)}
          </div>

          {turns.map((t, i) =>
            t.role === "assistant" ? (
              <div key={t.id} className="flex w-full flex-col gap-2 self-start">
                {/* slice 22 — design D: ชื่อและรูปคนตอบเหนือการ์ด แล้วการ์ดคำตอบกว้างเต็มแถว */}
                <div className="flex items-center gap-2 pl-1">
                  <Image src={activePersona.poses.greet} alt="" width={28} height={28} className="size-7 rounded-full bg-white object-cover" />
                  <span className="text-[13px] font-bold text-v3-navy">{activePersona.name}</span>
                </div>
                <div
                  data-testid="chat-bubble-ai"
                  data-failed={t.failed ? "1" : undefined}
                  className={t.failed
                    ? "break-keep rounded-[20px] border border-[#F2D3B3] bg-[#FFF9F2] px-4 py-4 text-[14px] leading-[24px] text-[#6B4A2B] shadow-[0_4px_16px_rgba(11,48,91,0.06)]"
                    : "break-keep rounded-[20px] border border-[#E6ECF7] bg-white px-4 py-4 text-[15px] leading-[26px] text-[#2B3A55] shadow-[0_4px_16px_rgba(11,48,91,0.08)]"}
                >
                  {t.loading && !t.content ? <TypingDots personaName={activePersona.name} />
                    : t.failed ? thaiBreakable(t.content)
                    : <AnswerBody text={t.content} />}
                </div>
                {!t.loading && t.content.trim() && (
                  <GoodDayReminders answer={t.content} question={turns.slice(0, i).reverse().find((x) => x.role === "user")?.content ?? ""} />
                )}
              </div>
            ) : (
              <div key={t.id} className="max-w-[85%] self-end">
                <div
                  data-testid="chat-bubble-user"
                  className="whitespace-pre-line break-keep v3-shadow-line rounded-[20px] rounded-tr-[6px] bg-v3-sapphire px-[18px] py-3 text-[15px] leading-[24px] text-white"
                >
                  {thaiBreakable(t.content)}
                </div>
              </div>
            ),
          )}

          {/* guard cards */}
          {guard === "OUT_OF_LIMIT" && (
            <div data-testid="chat-guard-credit" className="w-full rounded-[18px] bg-white p-4 text-center shadow-[0_2px_10px_rgba(26,38,77,0.10)]">
              <p className="text-[13px] font-bold leading-5 text-v3-navy">ชี่ไม่พอถาม AI แล้ว</p>
              <p className="mt-1 text-[12px] leading-4 text-v3-text-body">เติมชี่หรืออัปเกรดแพ็กเกจ (โควตาฟรีมากขึ้น) เพื่อคุยกับ{activePersona.name}ต่อได้เลย</p>
              <Link
                href="/v2/qi/buy"
                className="mt-3 grid h-11 w-full place-items-center rounded-full bg-v3-cyan text-sm font-bold text-white"
              >
                เติมชี่ / ดูแพ็คเกจ
              </Link>
            </div>
          )}
          {guard === "profile_incomplete" && (
            <div data-testid="chat-guard-profile" className="w-full rounded-[18px] bg-white p-4 text-center shadow-[0_2px_10px_rgba(26,38,77,0.10)]">
              <p className="text-[13px] font-bold leading-5 text-v3-navy">ข้อมูลวันเกิดยังไม่ครบ</p>
              <p className="mt-1 text-[12px] leading-4 text-v3-text-body">{activePersona.name}ต้องรู้วันเวลาเกิดก่อนถึงจะทำนายให้แม่นยำได้</p>
              <Link
                href="/v2/register"
                className="mt-3 grid h-11 w-full place-items-center rounded-full bg-v3-cyan text-sm font-bold text-white"
              >
                กรอกข้อมูลวันเกิด
              </Link>
            </div>
          )}
          {guard === "not_authenticated" && (
            <div data-testid="chat-guard-auth" className="w-full rounded-[18px] bg-white p-4 text-center shadow-[0_2px_10px_rgba(26,38,77,0.10)]">
              <p className="text-[13px] font-bold leading-5 text-v3-navy">ไม่พบข้อมูลผู้ใช้</p>
              <p className="mt-1 text-[12px] leading-4 text-v3-text-body">ลองเข้าสู่ระบบอีกครั้งเพื่อใช้แชท</p>
              <Link
                href="/v2/login"
                className="mt-3 grid h-11 w-full place-items-center rounded-full bg-v3-cyan text-sm font-bold text-white"
              >
                เข้าสู่ระบบ
              </Link>
            </div>
          )}
          </div>
          <div ref={bottomRef} />
        </div>

      {/* suggestion chips — starters first, then the canonical next questions */}
      {(showAllQuestions || !startersUsed || nextSuggestions.length > 0) && (
        <div className="w-full flex-none px-4 pb-1">
          <div className="mx-auto flex w-full max-w-[430px] flex-nowrap gap-2 overflow-x-auto pb-1">
            {!startersUsed &&
              STARTER_CHIPS.map((c) => (
                <button
                  key={c.label}
                  onClick={() => submit(c.question, c.topicId)}
                  disabled={busy}
                  data-testid="chat-chip-starter"
                  className="flex-none whitespace-nowrap rounded-full border border-[#D88FA9] bg-white/70 px-3 py-[7px] text-[12px] font-medium leading-4 text-v3-navy backdrop-blur transition hover:bg-white active:scale-[0.98] disabled:opacity-50"
                >
                  {c.label}
                </button>
              ))}
            {showAllQuestions &&
              SUGGESTED_QUESTION_ITEMS.map((item) => (
                <button
                  key={item.q}
                  onClick={() => submit(item.q, item.topicId)}
                  disabled={busy}
                  className="flex-none whitespace-nowrap rounded-full border border-[#D88FA9] bg-white/70 px-3 py-[7px] text-left text-[12px] font-medium leading-4 text-v3-navy backdrop-blur transition hover:bg-white active:scale-[0.98] disabled:opacity-50"
                >
                  {item.q}
                </button>
              ))}
            {startersUsed &&
              !showAllQuestions &&
              nextSuggestions.map((q) => (
                <button
                  key={q}
                  onClick={() => submit(q)}
                  disabled={busy}
                  data-testid="chat-chip-next"
                  className="flex-none whitespace-nowrap rounded-full border border-[#D88FA9] bg-white/70 px-3 py-[7px] text-[12px] font-medium leading-4 text-v3-navy backdrop-blur transition hover:bg-white active:scale-[0.98] disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
          </div>
        </div>
      )}

      {/* composer — 🎤 · input · send */}
      <div className="w-full flex-none px-4 pb-1 pt-1">
        <div className="mx-auto flex w-full max-w-[430px] items-center gap-2">
          {speechSupported && (
            <button
              onClick={startVoice}
              disabled={busy}
              aria-label={listening ? "หยุดฟังเสียง" : "พิมพ์ด้วยเสียง"}
              data-testid="chat-mic"
              className={
                (listening ? "bg-v3-error/10 text-v3-error ring-1 ring-v3-error/40" : "bg-white/80 text-v3-navy") +
                " grid h-11 w-11 flex-none place-items-center v3-shadow-line rounded-full transition disabled:opacity-50"
              }
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" strokeWidth="1.8" />
                <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          )}
          <div className="flex h-11 min-w-0 flex-1 items-center rounded-full border border-white bg-white/85 px-4 v3-shadow-line backdrop-blur">
            <input
              ref={inputRef}
              type="text"
              value={draft}
              disabled={busy}
              placeholder={busy ? `${activePersona.name}กำลังตอบ...` : `พิมพ์ถาม${activePersona.name}ได้เลย...`}
              data-testid="chat-input"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  submit()
                }
              }}
              // 16px: ต่ำกว่านี้ iOS ซูมเข้าเมื่อแตะ input (ทำให้ viewport เล็กลงอีกและเลื่อนมากขึ้น) — owner 2026-10-03
              className="min-w-0 flex-1 border-none bg-transparent text-[16px] text-v3-text-filled outline-none placeholder:text-v3-placeholder"
            />
          </div>
          <button
            onClick={() => submit()}
            disabled={busy || draft.trim().length === 0}
            aria-label="ส่งข้อความ"
            data-testid="chat-send"
            className="grid h-11 w-11 flex-none place-items-center rounded-full bg-v3-sapphire text-white transition hover:bg-v3-sapphire-hover active:scale-[0.97] disabled:opacity-40"
          >
            {/* Figma send-button: ลูกศรขวาสีเหลืองมะนาว E1FF00 บนวงกลม 1455A4 */}
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M4 12h15M13 5.5 19.5 12 13 18.5" stroke="#E1FF00" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      {voiceHint ? (
        <p data-testid="chat-voice-hint" className="mx-auto w-full max-w-[430px] flex-none px-4 pb-1 text-center text-[11px] leading-4 text-v3-error">
          {voiceHint}
        </p>
      ) : null}

      {/* disclaimer — Figma fine print under the composer (+ safe-area inset กันโดนแถบ home ล่างบนมือถือ) */}
      <div
        data-testid="chat-disclaimer"
        className="mx-auto w-full max-w-[430px] flex-none px-6 pb-2 text-center text-[9px] leading-[13px] text-v3-text-muted"
        style={{ paddingBottom: "calc(0.5rem + env(safe-area-inset-bottom))" }}
      >
        {DISCLAIMER_LINES.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </div>
  )
}

export default ChatScreen
