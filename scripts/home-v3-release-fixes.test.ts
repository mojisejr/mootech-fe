// scripts/home-v3-release-fixes.test.ts — home v3 slice 26: ข้อตัดสินก่อนปล่อย D1 และ D5 (เจ้าของ 2026-12-08). PURE
//
// 🔴 MUTANT CONTRACT:
//   RF1 (D1) ป้ายตัวหนาที่บอกผังดวง (ดิถี / ก้านฟ้า / กิ่งดิน) ถูกตัด เนื้อคำทำนายอยู่ครบ · ป้ายอื่นคงไว้
//   RF2 (D1) ฉบับเพื่อนในแอปตัดทุกช่องข้อความ (บุคลิก นิสัย ความรัก ข้อควรระวัง เทพ จังหวะปี/เดือน) และไม่แตะช่องอื่น
//   RF3 (D1) จอแยก **ป้าย** เป็นตัวหนา · ** ที่ไม่ครบคู่เป็นข้อความธรรมดา
//   RF4 (D5) ชื่อแพ็กเกจบนป๊อปอัป = ชื่อ + รอบ
import { describe, it, expect } from 'vitest'
import { proseParts, readingForInAppFriend, withoutChartLabels } from '@/features/v2-friends/reading-text'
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
