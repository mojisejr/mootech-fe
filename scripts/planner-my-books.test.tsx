// scripts/planner-my-books.test.tsx — การ์ด "Planner ของฉัน" ในโปรไฟล์: คนซื้อแล้วโหลดเล่มซ้ำได้โดยไม่ต้องมีอีเมล
import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MyPlannersCard } from '@/features/v2-account/components/MyPlannersCard'

afterEach(cleanup)

describe('MyPlannersCard', () => {
  it('ยังไม่เคยซื้อ → ไม่ขึ้นการ์ด', () => {
    render(<MyPlannersCard books={[]} />)
    expect(screen.queryByTestId('account-my-planners')).toBeNull()
  })
  it('เล่มที่เสร็จ = ปุ่มดาวน์โหลดไปที่ลิงก์โหลด · เล่มที่กำลังทำ = ดูสถานะ', () => {
    render(<MyPlannersCard books={[
      { token: 'AAA', coverName: 'คุณพล', theme: 1, status: 'READY', progress: 100 },
      { token: 'BBB', coverName: 'คุณมูมู่', theme: 2, status: 'BUILDING', progress: 30 },
    ]} />)
    const rows = screen.getAllByTestId('account-planner')
    expect(rows.map((r) => r.getAttribute('href'))).toEqual(['/api/v2/planner/download?t=AAA', '/planner/o/BBB'])
    expect(rows[0].textContent).toContain('คุณพล')
    expect(rows[0].textContent).toContain('ดาวน์โหลด')
    expect(rows[1].textContent).toContain('ดูสถานะ')
  })
})
