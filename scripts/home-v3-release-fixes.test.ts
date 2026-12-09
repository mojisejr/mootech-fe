// scripts/home-v3-release-fixes.test.ts — home v3 slice 26: ข้อตัดสินก่อนปล่อย D1 และ D5 (เจ้าของ 2026-12-08). PURE
//
// 🔴 MUTANT CONTRACT:
//   RF1 (D1) ป้ายตัวหนาที่บอกผังดวง (ดิถี / ก้านฟ้า / กิ่งดิน) ถูกตัด เนื้อคำทำนายอยู่ครบ · ป้ายอื่นคงไว้
//   RF2 (D1) ฉบับเพื่อนในแอปตัดทุกช่องข้อความ (บุคลิก นิสัย ความรัก ข้อควรระวัง เทพ จังหวะปี/เดือน) และไม่แตะช่องอื่น
//   RF3 (D1) จอแยก **ป้าย** เป็นตัวหนา · ** ที่ไม่ครบคู่เป็นข้อความธรรมดา
//   RF4 (D5) ชื่อแพ็กเกจบนป๊อปอัป = ชื่อ + รอบ
//   RF5 (slice 27, เจ้าของ 2026-12-10) เพื่อนในแอปไม่เห็นป้ายตัวหนาเลย: ป้ายไทยล้วนต้นย่อหน้าถูกตัด · ** กลางประโยคเหลือแค่ตัวหนังสือ
//       · เนื้อคำทำนายอยู่ครบ · ย่อหน้าที่มีแต่ป้ายหายทั้งย่อหน้า
import { describe, it, expect } from 'vitest'
import { proseParts, readingForInAppFriend, withoutBoldLabels, withoutChartLabels } from '@/features/v2-friends/reading-text'
import { packageLabel } from '@/features/v2-home/components/PromoPopup'

describe('RF1 withoutChartLabels', () => {
  it('ตัดป้าย ดิถี และป้ายที่มีก้าน/กิ่ง เหลือเนื้อ', () => {
    expect(withoutChartLabels('**ดิถี 庚 (ทอง) · แข็ง** มั่นใจในตัวเอง')).toBe('มั่นใจในตัวเอง')
    expect(withoutChartLabels('**甲午** ขยัน\n\n**ราศีล่าง 午** ใจร้อน')).toBe('ขยัน\n\nใจร้อน')
  })
  it('ป้ายที่ไม่บอกผังดวงคงไว้ · ข้อความไม่มีป้ายไม่เปลี่ยน', () => {
    expect(withoutChartLabels('**ความรัก** รักจริง')).toBe('**ความรัก** รักจริง')
    expect(withoutChartLabels('รักจริง')).toBe('รักจริง')
  })
})

describe('RF2 readingForInAppFriend', () => {
  it('ตัดทุกช่องข้อความ ช่องอื่นคงเดิม', () => {
    const out = readingForInAppFriend({
      prediction: { personality: '**ดิถี 庚 · แข็ง** ก', habit: null, love: '**乙** ข' },
      cautions: ['**ดิถี 庚 · แข็ง** ค'], deity: 'เทพ', luck: { year: { label: 'Y', text: '**丙午** ง' }, month: null }, extra: 1,
    })
    expect(out).toEqual({
      prediction: { personality: 'ก', habit: null, love: 'ข' },
      cautions: ['ค'], deity: 'เทพ', luck: { year: { label: 'Y', text: 'ง' }, month: null }, extra: 1,
    })
  })
  it('รูปร่างไม่รู้จัก → ส่งต่อตามเดิม', () => {
    expect(readingForInAppFriend(null)).toBeNull()
    expect(readingForInAppFriend('x')).toBe('x')
  })
})

describe('RF3 proseParts', () => {
  it('แยกตัวหนา', () => {
    expect(proseParts('**ดิถี 庚** เนื้อ')).toEqual([{ text: 'ดิถี 庚', bold: true }, { text: ' เนื้อ', bold: false }])
  })
  it('** ไม่ครบคู่ = ข้อความธรรมดา', () => {
    expect(proseParts('a ** b')).toEqual([{ text: 'a ** b', bold: false }])
  })
})

describe('RF4 packageLabel', () => {
  it('ชื่อ + รอบ · ไม่มีรอบ = ชื่ออย่างเดียว', () => {
    expect(packageLabel({ name: 'Mumate Pro', period: 'รายเดือน' })).toBe('Mumate Pro รายเดือน')
    expect(packageLabel({ name: 'Mumate+', period: '' })).toBe('Mumate+')
  })
})

describe('RF5 withoutBoldLabels (เพื่อนในแอป)', () => {
  it('ป้ายไทยล้วนต้นย่อหน้าถูกตัด เนื้ออยู่ครบ', () => {
    expect(withoutBoldLabels('**มะโรง×จอ** ปะทะกันแรง\n\n**ราศีบนเสาวัน มหาสมุทร (น้ำเอี๊ยง)** ใจกว้าง')).toBe('ปะทะกันแรง\n\nใจกว้าง')
    expect(withoutBoldLabels('**ความรัก** รักจริง')).toBe('รักจริง')
  })
  it('ป้ายผังดวงกลางประโยคหายทั้งป้าย · ** อื่นกลางประโยคเหลือแค่ตัวหนังสือ', () => {
    expect(withoutBoldLabels('ช่วงนี้ **ดิถี 庚 · แข็ง** มั่นใจ')).toBe('ช่วงนี้ มั่นใจ')
    expect(withoutBoldLabels('ช่วงนี้ **ระวัง** การเงิน')).toBe('ช่วงนี้ ระวัง การเงิน')
  })
  it('ย่อหน้าที่มีแต่ป้าย → หายทั้งย่อหน้า ไม่เหลือบรรทัดว่างซ้อน · ไม่มี ** ดิบเหลือ', () => {
    const out = withoutBoldLabels('ก\n\n**มะโรง×จอ**\n\nข **x')
    expect(out).toBe('ก\n\nข x')
    expect(out).not.toContain('**')
  })
  it('ฉบับเพื่อนในแอปใช้กติกานี้ทุกช่อง', () => {
    expect(readingForInAppFriend({ prediction: { love: '**มะโรง×จอ** ก' }, cautions: ['**ระวัง** ข'], deity: '**เทพ** ค', luck: { year: { label: 'ปี', text: '**ปีจร** ง' } } }))
      .toEqual({ prediction: { love: 'ก' }, cautions: ['ข'], deity: 'ค', luck: { year: { label: 'ปี', text: 'ง' } } })
  })
})
