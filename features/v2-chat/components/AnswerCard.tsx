// features/v2-chat/components/AnswerCard.tsx — a ถามซินแส answer as a formatted card (CIEL mumate-home-v3-001
// slice 22, design D). Text only: every string is rendered as a React text node, never as HTML.
import React from "react"
import { thaiBreakable } from "@/lib/th/thai-breakable"
import {
  CHIP_LABEL_MAX, LEAD_MAX, labelled, paragraphLength, parseAnswer, sectionTitle, splitTimes, type Inline,
} from "../answer-format"

function Text({ s }: { s: string }) {
  return (
    <>
      {splitTimes(s).map((p, i) =>
        p.time ? <span key={i} className="whitespace-nowrap tabular-nums">{p.text}</span> : <React.Fragment key={i}>{thaiBreakable(p.text)}</React.Fragment>,
      )}
    </>
  )
}

function Runs({ inl, bold = "font-bold text-v3-sapphire" }: { inl: Inline[]; bold?: string }) {
  return <>{inl.map((r, i) => (r.bold ? <strong key={i} className={bold}><Text s={r.text} /></strong> : <Text key={i} s={r.text} />))}</>
}

const Chip = ({ label }: { label: string }) => (
  <span data-testid="chat-answer-chip" className="w-fit flex-none rounded-full bg-v3-lime px-2.5 text-[12px] font-bold leading-6 text-v3-navy">{thaiBreakable(label)}</span>
)
const Dot = () => <span aria-hidden className="mt-[10px] size-1.5 flex-none rounded-full bg-v3-sapphire" />

export function AnswerBody({ text }: { text: string }) {
  const blocks = parseAnswer(text)
  let first = true
  return (
    <div data-testid="chat-answer-body" className="flex flex-col gap-3.5">
      {blocks.map((b, i) => {
        const title = sectionTitle(b)
        if (title !== null) {
          first = false
          return <p key={i} data-testid="chat-answer-heading" className="-mb-1 text-[15px] font-bold leading-6 text-v3-sapphire"><Text s={title} /></p>
        }
        if (b.type === "p") {
          const lead = first && paragraphLength(b) <= LEAD_MAX
          first = false
          return (
            <p key={i} data-testid={lead ? "chat-answer-lead" : undefined} className={lead ? "text-[16px] font-medium leading-[27px] text-v3-navy" : undefined}>
              {b.lines.map((l, j) => <React.Fragment key={j}>{j > 0 && <br />}<Runs inl={l} /></React.Fragment>)}
            </p>
          )
        }
        first = false
        if (b.type === "h") return <p key={i} data-testid="chat-answer-heading" className="text-[15px] font-bold text-v3-sapphire"><Runs inl={b.inl} bold="" /></p>
        const ordered = b.type === "ol"
        const start = b.type === "ol" ? b.start : 1
        return (
          <div key={i} data-testid={ordered ? "chat-answer-ol" : "chat-answer-ul"} role="list" className="divide-y divide-[#E6ECF7] overflow-hidden rounded-[14px] border border-[#E6ECF7]">
            {b.items.map((it, j) => {
              const lb = labelled(it)
              const num = ordered
                ? <span aria-hidden className="mt-0.5 grid size-6 flex-none place-items-center rounded-full bg-v3-sapphire text-[12px] font-bold text-white">{start + j}</span>
                : null
              let body: React.ReactNode
              if (lb && lb.label.length <= CHIP_LABEL_MAX) {
                body = num ? (
                  <>
                    {num}
                    <span className="flex min-w-0 flex-col gap-1"><Chip label={lb.label} /><span><Runs inl={lb.rest} /></span></span>
                  </>
                ) : (
                  <>
                    <span className="mt-0.5 flex-none"><Chip label={lb.label} /></span>
                    <span className="min-w-0"><Runs inl={lb.rest} /></span>
                  </>
                )
              } else if (lb) {
                body = (
                  <>
                    {num ?? <Dot />}
                    <span className="flex min-w-0 flex-col"><span className="font-bold text-v3-navy"><Text s={lb.label} /></span><span><Runs inl={lb.rest} /></span></span>
                  </>
                )
              } else {
                body = (
                  <>
                    {num ?? <Dot />}
                    <span className="min-w-0"><Runs inl={it} /></span>
                  </>
                )
              }
              return <div key={j} role="listitem" className="flex items-start gap-3 px-3.5 py-2.5">{body}</div>
            })}
          </div>
        )
      })}
    </div>
  )
}
