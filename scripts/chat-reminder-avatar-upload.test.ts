// @vitest-environment jsdom
// CIEL mumate-home-v3-001 plan 1.8 (owner 2026-12-05)
//   slice 23 · the 🔔 good-day reminder chips: a question about a lucky colour or number is not a day question
//   slice 24 · the profile photo: every picture the browser can decode goes up as a JPEG, whatever its size
//              (a small HEIC used to go as it was, and the engine's sharp could not read it)
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isGoodDayQuestion, parseThaiDates } from '@/features/v2-chat/good-day-dates'
import { prepareAvatarUpload } from '@/lib/v2/avatar-upload'

describe('23 · good-day reminder rule', () => {
  it.each([
    ['ขอฤกษ์ดีวันไหนเหมาะเซ็นสัญญาในเดือนธันวาคมนี้', true],
    ['เดือนนี้วันมงคลวันไหน', true],
    ['วันดีขึ้นบ้านใหม่', true],
    ['สีมงคลวันนี้สีอะไร', false],
    ['เลขมงคลของฉันคืออะไร', false],
    ['ดวงวันนี้เป็นยังไง', false],
  ])('%s → %s', (q, expected) => expect(isGoodDayQuestion(q)).toBe(expected))

  it('dates are still read from the answer', () => {
    expect(parseThaiDates('แนะนำวันเสาร์ที่ 5 ธันวาคม 2569 และวันอังคารที่ 15 ธันวาคม 2569')).toEqual(['2026-12-05', '2026-12-15'])
  })
})

describe('24 · profile photo upload', () => {
  const realImage = globalThis.Image
  afterEach(() => {
    globalThis.Image = realImage
    vi.restoreAllMocks()
  })

  function stubBrowser(decodes: boolean) {
    // jsdom decodes nothing and has no canvas: stand in for a browser that can (or cannot) read the picture
    class FakeImage {
      naturalWidth = 2000
      naturalHeight = 1000
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_v: string) { setTimeout(() => (decodes ? this.onload?.() : this.onerror?.()), 0) }
    }
    globalThis.Image = FakeImage as unknown as typeof Image
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const draw = vi.fn()
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: draw }), toDataURL: () => 'data:image/jpeg;base64,AAAA' }
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => (tag === 'canvas' ? canvas : realCreate(tag))) as typeof document.createElement)
    return { canvas, draw }
  }

  it('a SMALL picture is re-encoded as a JPEG too (before, under 1 MB went as it was)', async () => {
    const { canvas } = stubBrowser(true)
    const small = new File([new Uint8Array(20_000)], 'IMG_0001.HEIC', { type: 'image/heic' })
    const out = await prepareAvatarUpload(small)
    expect(out).toEqual({ dataUrl: 'data:image/jpeg;base64,AAAA', mime: 'image/jpeg' })
    expect([canvas.width, canvas.height]).toEqual([512, 256]) // long edge 512
  })

  it('a picture the browser cannot decode goes as it is (the engine decodes HEIC itself)', async () => {
    stubBrowser(false)
    const heic = new File([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], 'IMG_0002.HEIC', { type: 'image/heic' })
    const out = await prepareAvatarUpload(heic)
    expect(out.mime).toBe('image/heic')
    expect(out.dataUrl.startsWith('data:image/heic;base64,')).toBe(true)
  })
})
