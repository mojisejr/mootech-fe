// วันเกิดแบบ วัน / เดือน / ปี พ.ศ. — ไม่ใช้ <input type="date"> เพราะโชว์ปีเป็น ค.ศ. หรือ พ.ศ. ตามเครื่องลูกค้า: กรอกปีผิดศักราชคือได้เล่มผิดทั้งเล่ม.
import { useEffect, useState } from 'react'

const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']
const SELECT = 'h-[52px] w-full min-w-0 rounded-[14px] border border-v3-border-input bg-white px-2 text-base text-v3-text-filled focus:border-v3-sapphire focus:outline-none focus:ring-2 focus:ring-v3-sapphire/20 disabled:bg-[#F3F4F6] disabled:text-v3-placeholder'
const LABEL = 'mb-1.5 text-sm font-semibold text-v3-navy'
const pad = (n: number) => String(n).padStart(2, '0')
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)

export function thaiDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return m ? `${d} ${MONTHS[m - 1]} ${y + 543}` : ''
}

export function BirthDatePicker({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const [p, setP] = useState({ d: '', m: '', y: '' })
  // ค่าจากร่างหรือบัญชีมาทีหลัง → แสดงตาม; ค่าว่างที่เกิดจากเลือกยังไม่ครบต้องไม่ล้างช่องที่เลือกแล้ว
  useEffect(() => { if (value) { const [y, m, d] = value.split('-'); setP({ d: String(+d), m: String(+m), y: String(+y) }) } }, [value])
  const thisYear = new Date().getFullYear()
  const upd = (patch: Partial<typeof p>) => {
    const n = { ...p, ...patch }
    // 31 กุมภาพันธ์ → ล้างช่องวันให้เลือกใหม่ ห้ามปัดเป็น 28 ให้เอง (วันเกิดผิด = เล่มผิดทั้งเล่ม)
    if (n.d && n.m && +n.d > new Date(Date.UTC(+(n.y || 2000), +n.m, 0)).getUTCDate()) n.d = ''
    setP(n)
    onChange(n.d && n.m && n.y ? `${n.y}-${pad(+n.m)}-${pad(+n.d)}` : '')
  }
  return (
    <fieldset>
      <legend className={LABEL}>วันเดือนปีเกิด</legend>
      <div className="grid grid-cols-[1fr_1.6fr_1.3fr] gap-2">
        <select aria-label="วันที่เกิด" className={SELECT} value={p.d} onChange={(e) => upd({ d: e.target.value })}><option value="" disabled>วัน</option>{range(1, 31).map((n) => <option key={n} value={n}>{n}</option>)}</select>
        <select aria-label="เดือนเกิด" className={SELECT} value={p.m} onChange={(e) => upd({ m: e.target.value })}><option value="" disabled>เดือน</option>{MONTHS.map((t, i) => <option key={t} value={i + 1}>{t}</option>)}</select>
        <select aria-label="ปีเกิด พ.ศ." className={SELECT} value={p.y} onChange={(e) => upd({ y: e.target.value })}><option value="" disabled>ปี พ.ศ.</option>{range(1920, thisYear).reverse().map((n) => <option key={n} value={n}>{n + 543}</option>)}</select>
      </div>
    </fieldset>
  )
}

export function TimePicker({ value, disabled, onChange }: { value: string; disabled: boolean; onChange: (t: string) => void }) {
  const [p, setP] = useState({ h: '', m: '' })
  useEffect(() => { if (value) { const [h, m] = value.split(':'); setP({ h, m }) } else if (disabled) setP({ h: '', m: '' }) }, [value, disabled])
  const upd = (patch: Partial<typeof p>) => { const n = { ...p, ...patch }; setP(n); onChange(n.h && n.m ? `${n.h}:${n.m}` : '') }
  return (
    <fieldset disabled={disabled}>
      <legend className={LABEL}>เวลาเกิด</legend>
      <div className="grid grid-cols-2 gap-2">
        <select aria-label="ชั่วโมงเกิด" className={SELECT} value={p.h} onChange={(e) => upd({ h: e.target.value })}><option value="" disabled>ชั่วโมง</option>{range(0, 23).map((n) => <option key={n} value={pad(n)}>{pad(n)}</option>)}</select>
        <select aria-label="นาทีเกิด" className={SELECT} value={p.m} onChange={(e) => upd({ m: e.target.value })}><option value="" disabled>นาที</option>{range(0, 59).map((n) => <option key={n} value={pad(n)}>{pad(n)}</option>)}</select>
      </div>
    </fieldset>
  )
}
