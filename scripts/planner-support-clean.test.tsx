// The two real Planner support entry points must identify the same official OA. No external link is opened.
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import MyPlannerPage from '@/pages/planner/my'
import PlannerDeliveryPage from '@/pages/planner/o/[token]'
import { ReviewAndPay } from '@/features/planner/ReviewAndPay'
import V2QrPage from '@/pages/v2/shop/qrcode'
import V2ResultPage from '@/pages/v2/shop/result'

const nav = vi.hoisted(() => ({ query: {} as Record<string,string>, isReady: true, push: vi.fn(), replace: vi.fn() }))
vi.mock('next/router', () => ({ useRouter: () => nav }))
vi.mock('@/features/auth/hooks/useV2AuthGate', () => ({ useV2AuthGate: () => ({ status: 'anon' }) }))
vi.mock('@/features/v2-shop/useChargeStatus', () => ({
  useChargeStatus: () => ({ status: null, method: null, phase: null, qrDeadline: null, failureCode: null, tierCode: null, rowPackageCode: null, check: vi.fn() }),
}))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/lib/auth/use-current-user', () => ({ useCurrentUser: () => ({ userId: '', status: 'anon' }) }))
vi.mock('@/features/v2-shop/useCheckout', () => ({ useCheckout: () => ({ quote: null, loading: false, busy: false }) }))

const fetchMock = vi.fn()
const paid = { paid: true, guest: true, status: 'READY', progress: 100, packageCode: 'PLANNER_2027', theme: 1,
  coverName: 'Synthetic QA', memberCode: 'TEST-ONLY', receipt: { orderId: 'ORDER123', method: 'promptpay', amountSatang: 79000, paidAt: '2026-12-24T01:00:00Z' } }
beforeEach(() => { nav.query = { token: 'A'.repeat(32) }; nav.isReady=true; nav.push.mockClear(); nav.replace.mockClear(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const support = () => screen.getByRole('link', { name: /ติดต่อทีมงานทาง LINE @mumate\.co/ })
function assertOfficialLink(link: HTMLElement) {
  expect(link.getAttribute('href')).toBe('https://line.me/R/ti/p/%40mumate.co')
  expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  expect(link.getAttribute('target')).toBe('_blank')
}

describe('Planner clean no-email purchase flow', () => {
  it('identifies the correct LINE OA on My Planner, including when no guest books are found', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401 })
    render(<MyPlannerPage />)
    assertOfficialLink(support())
    await waitFor(() => expect(screen.getByText(/ยังไม่พบเล่มในเบราว์เซอร์/)).toBeTruthy())
  })

  it('identifies the same LINE OA on the real delivery page (mocked response only)', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => paid })
    render(<PlannerDeliveryPage oneClick={false} />)
    await waitFor(() => expect(screen.getByText('Planner ของคุณเสร็จแล้ว')).toBeTruthy())
    assertOfficialLink(support())
    expect(support().getAttribute('href')).not.toContain('ORDER123')
    expect(screen.queryByRole('button', { name: 'รับสิทธิ์สมาชิกเลย' })).toBeNull()
  })

  it('dismisses only successful copy feedback so it cannot permanently obscure the receipt', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => paid })
    render(<PlannerDeliveryPage oneClick={false} />)
    await waitFor(() => expect(screen.getByText('Planner ของคุณเสร็จแล้ว')).toBeTruthy())
    const prior = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value:{writeText} })
    vi.useFakeTimers()
    try {
      await act(async () => { fireEvent.click(screen.getByRole('button', {name:'คัดลอกเลขคำสั่งซื้อ (ใช้ติดต่อทีมงาน)'})) })
      expect(screen.getByText('คัดลอกแล้ว')).toBeTruthy()
      await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
      expect(screen.queryByText('คัดลอกแล้ว')).toBeNull()
      writeText.mockRejectedValueOnce(new Error('clipboard denied'))
      await act(async () => { fireEvent.click(screen.getByRole('button', {name:'คัดลอกเลขคำสั่งซื้อ (ใช้ติดต่อทีมงาน)'})) })
      await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
      expect(screen.getByText('คัดลอกไม่ได้ แตะค้างที่โค้ดเพื่อคัดลอก')).toBeTruthy()
    } finally {
      vi.useRealTimers()
      if (prior) Object.defineProperty(navigator, 'clipboard', prior)
      else Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('offers a real recovery path and official support link for an invalid or expired token', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404 })
    render(<PlannerDeliveryPage oneClick={false} />)
    await waitFor(() => expect(screen.getByText('ไม่พบคำสั่งซื้อนี้')).toBeTruthy())
    expect(screen.getByRole('link', { name: 'Planner ของฉัน' }).getAttribute('href')).toBe('/planner/my')
    assertOfficialLink(support())
  })

  it('does not promise delivery by email on the review step', () => {
    render(<ReviewAndPay form={{packageCode:'PLANNER_2027', theme:1, coverName:'Synthetic QA', deliveryEmail:'qa@example.test', birthDate:'2000-01-01', birthTime:'12:00', birthTimeUnknown:false, sexAtBirth:'male'}} orderId={null} onOrderSaved={vi.fn()} onEdit={vi.fn()} onLogin={vi.fn()} />)
    expect(screen.queryByText('ส่งไฟล์ไปที่')).toBeNull()
    expect(screen.getByText('อีเมลติดต่อ')).toBeTruthy()
    expect(screen.getByText(/ไม่ได้ส่งไฟล์ทางอีเมล/)).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Planner guest payment recovery', () => {
  it('waits for route query hydration instead of forcing an anonymous guest into login', () => {
    nav.isReady = false
    nav.query = {}
    const { rerender } = render(<V2QrPage />)
    expect(screen.queryByText('เปิด QR ชำระเงินไม่ได้')).toBeNull()
    nav.isReady = true
    nav.query = { package_code:'PLANNER_2027' }
    rerender(<V2QrPage />)
    expect(screen.getByText('เปิด QR ชำระเงินไม่ได้')).toBeTruthy()
    expect(screen.getByRole('link', {name:'Planner ของฉัน'}).getAttribute('href')).toBe('/planner/my')
    expect(screen.getByRole('link', {name:'กลับไปดูคำสั่งซื้อ'}).getAttribute('href')).toBe('/planner/order')
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('offline Planner result without a charge opens My Planner to check; back returns to Planner rather than generic shop', () => {
    nav.query = {package_code:'PLANNER_2027',state:'OFFLINE'}
    render(<V2ResultPage />)
    fireEvent.click(screen.getByTestId('result-retry-same'))
    expect(nav.push).toHaveBeenCalledWith('/planner/my')
    const location = window.location
    const assign = vi.fn()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...location, assign } })
    try {
      fireEvent.click(screen.getByTestId('result-done'))
      expect(assign).toHaveBeenCalledWith('/planner')
      expect(nav.push).not.toHaveBeenCalledWith('/v2/shop')
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: location })
    }
  })
})
