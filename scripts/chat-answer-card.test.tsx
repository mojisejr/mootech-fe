// @vitest-environment jsdom
// ถามซินแส answers as a formatted card (CIEL mumate-home-v3-001 slice 22, design D, owner 2026-12-03).
//   parser · bold, bullet/numbered lists, headings, an unclosed ** mid-stream, plain text, no HTML ever
//   card   · lead, section heading, label chips vs long labels, number circles, times kept whole
//   screen · persona name above the card, failed card, the mascot collapses once there are turns unless chosen
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { inlines, labelled, parseAnswer, sectionTitle, splitTimes } from '@/features/v2-chat/answer-format'
import { AnswerBody } from '@/features/v2-chat/components/AnswerCard'

const h = vi.hoisted(() => ({ turns: [] as Array<{ id: string; role: 'user' | 'assistant'; content: string; loading?: boolean; failed?: boolean }> }))
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), query: {}, pathname: '/v2/chat' }) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/features/v2-chat/useBaziChatStream', () => ({ useBaziChatStream: () => ({ turns: h.turns, busy: false, guard: null, send: vi.fn() }) }))
import { ChatScreen } from '@/features/v2-chat/components/ChatScreen'

const plain = (s: string | null | undefined) => (s ?? '').replace(/​/g, '')
const TODAY = `วันนี้ดวงอยู่ในเกณฑ์ดีพอใช้ครับ

สำหรับวันนี้ ผมแนะนำช่วงเวลามงคล ดังนี้ครับ:
*   **ช่วงบ่าย:** เวลา 11:00 - 12:59 น. และ 13:00 - 14:59 น.
*   **ช่วงดึก:** เวลา 01:00 - 02:59 น. เป็นช่วงที่พลังงานเกื้อกูลครับ

ภาพรวมคือการประคองตัวครับ`
const MONEY = `ปีหน้าการเงินเป็นจังหวะ "ตั้งรับ" ครับ

**สิ่งที่ควรระวังและคำแนะนำจากผม:**
1. **การลงทุน:** เลี่ยงการเก็งกำไรระยะสั้นครับ
2. **การบริหารจัดการ:** ทบทวนรายรับ-รายจ่ายครับ`
const DATES = `มีวันมงคลให้เลือกครับ:
- **วันอังคารที่ 15 ธันวาคม 2569:** เหมาะในช่วง **บ่าย (13:00-14:59 น.)** ครับ`

beforeEach(() => {
  h.turns = []
  try { window.localStorage.clear() } catch { /* */ }
  Element.prototype.scrollIntoView = vi.fn() // jsdom has none; the screen scrolls to the newest turn
})
afterEach(() => cleanup())

describe('22 · parser', () => {
  it('bold runs, and an unclosed ** or a lone * mid-stream is dropped, never shown', () => {
    expect(inlines('ใช้ **สีเขียว** ครับ')).toEqual([{ text: 'ใช้ ' }, { text: 'สีเขียว', bold: true }, { text: ' ครับ' }])
    expect(inlines('1. **การบริหาร').map((r) => r.text).join('')).toBe('1. การบริหาร')
    expect(inlines('ราคา * ลด')).toEqual([{ text: 'ราคา * ลด' }])
    expect(inlines('*เน้น* นิด').map((r) => r.text).join('')).toBe('เน้น นิด')
  })
  it('paragraphs, bullet and numbered lists, headings', () => {
    const b = parseAnswer(TODAY)
    expect(b.map((x) => x.type)).toEqual(['p', 'p', 'ul', 'p'])
    expect(parseAnswer(MONEY).map((x) => x.type)).toEqual(['p', 'p', 'ol'])
    expect(parseAnswer('## หัวข้อ\nเนื้อ').map((x) => x.type)).toEqual(['h', 'p'])
    expect(parseAnswer('')).toEqual([])
  })
  it('labels, section titles and times', () => {
    const ul = parseAnswer(TODAY)[2] as { items: ReturnType<typeof inlines>[] }
    expect(labelled(ul.items[0])?.label).toBe('ช่วงบ่าย')
    expect(sectionTitle(parseAnswer(MONEY)[1])).toBe('สิ่งที่ควรระวังและคำแนะนำจากผม')
    expect(splitTimes('เวลา 11:00 - 12:59 น. และ 01:00').filter((p) => p.time).map((p) => p.text)).toEqual(['11:00 - 12:59 น.', '01:00'])
  })
})

describe('22 · card', () => {
  it('renders no raw markdown and never injects markup from the model', () => {
    const { container } = render(<AnswerBody text={`${TODAY}\n\n<img src=x onerror="alert(1)"> <b>bold</b>`} />)
    expect(plain(container.textContent)).not.toContain('**')
    expect(plain(container.textContent)).not.toMatch(/^\s*\*/m)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('b')).toBeNull()
    expect(plain(container.textContent)).toContain('<img src=x')
  })
  it('lead for a short opener, chips for short labels, times kept whole', () => {
    render(<AnswerBody text={TODAY} />)
    expect(plain(screen.getByTestId('chat-answer-lead').textContent)).toBe('วันนี้ดวงอยู่ในเกณฑ์ดีพอใช้ครับ')
    expect(screen.getAllByTestId('chat-answer-chip').map((e) => plain(e.textContent))).toEqual(['ช่วงบ่าย', 'ช่วงดึก'])
    const nowrap = [...document.querySelectorAll('.whitespace-nowrap')].map((e) => e.textContent)
    expect(nowrap).toContain('11:00 - 12:59 น.')
    expect(nowrap).toContain('01:00 - 02:59 น.')
  })
  it('a long opener is body text; section heading; numbered rows with chips', () => {
    render(<AnswerBody text={`${'ก'.repeat(200)}\n\n${MONEY}`} />)
    expect(screen.queryByTestId('chat-answer-lead')).toBeNull()
    expect(plain(screen.getByTestId('chat-answer-heading').textContent)).toBe('สิ่งที่ควรระวังและคำแนะนำจากผม')
    const ol = screen.getByTestId('chat-answer-ol')
    expect(ol.querySelectorAll('[role="listitem"]').length).toBe(2)
    expect(plain(ol.textContent)).toContain('1การลงทุน')
  })
  it('a long label (a full date) is a bold line, not a chip', () => {
    render(<AnswerBody text={DATES} />)
    expect(screen.queryAllByTestId('chat-answer-chip')).toHaveLength(0)
    expect(plain(screen.getByTestId('chat-answer-ul').textContent)).toContain('วันอังคารที่ 15 ธันวาคม 2569')
  })
})

describe('22 · screen', () => {
  it('the answer is a card under the persona name; the question bubble stays', () => {
    h.turns = [{ id: 'u', role: 'user', content: 'ดวงวันนี้' }, { id: 'a', role: 'assistant', content: TODAY }]
    render(<ChatScreen />)
    const card = screen.getByTestId('chat-bubble-ai')
    expect(card.querySelector('[data-testid="chat-answer-body"]')).toBeTruthy()
    expect(plain(card.parentElement?.textContent)).toContain('เสี่ยวมู่')
    expect(screen.getByTestId('chat-bubble-user').className).toContain('text-[15px]')
  })
  it('a failed answer is plain text in the warning card', () => {
    h.turns = [{ id: 'u', role: 'user', content: 'x' }, { id: 'a', role: 'assistant', content: 'ขออภัย **ลองใหม่**', failed: true }]
    render(<ChatScreen />)
    const card = screen.getByTestId('chat-bubble-ai')
    expect(card.getAttribute('data-failed')).toBe('1')
    expect(card.querySelector('[data-testid="chat-answer-body"]')).toBeNull()
  })
  it('mascot: open with no turns, collapsed once there are turns, and a member choice wins', () => {
    const { unmount } = render(<ChatScreen />)
    expect(screen.getByRole('button', { name: 'ย่อมาสคอต' })).toBeTruthy()
    unmount()
    h.turns = [{ id: 'u', role: 'user', content: 'x' }, { id: 'a', role: 'assistant', content: 'ok' }]
    const second = render(<ChatScreen />)
    const toggle = screen.getByRole('button', { name: 'ขยายมาสคอต' })
    fireEvent.click(toggle)
    expect(window.localStorage.getItem('mumate:chat:mascotOpen')).toBe('1')
    second.unmount()
    render(<ChatScreen />)
    expect(screen.getByRole('button', { name: 'ย่อมาสคอต' })).toBeTruthy()
  })
})
