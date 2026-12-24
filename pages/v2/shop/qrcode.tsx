// MuMate v2 — จอ QR พร้อมเพย์ (mootech-fe#363). Behind the v2 gate. Glue only; the rules live in QrScreen.
import { useEffect } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import type { GetServerSideProps } from 'next'
import { v2RedirectIfUnauthed } from '@/lib/v2/gate'
import { useV2AuthGate } from '@/features/auth/hooks/useV2AuthGate'
import { AuthLoadingGate } from '@/features/v2-shell/components/AuthLoadingGate'
import { QrScreen } from '@/features/v2-shop/components/QrScreen'
import { formatSatang } from '@/features/v2-shop/usePackagePrice'
import { isPlannerPack } from '@/lib/planner/config'

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  ctx.res.setHeader('Cache-Control', 'no-store, must-revalidate')
  const redirect = v2RedirectIfUnauthed(ctx.req)
  if (redirect) return redirect
  return { props: {} }
}

export default function V2QrPage() {
  const router = useRouter()
  // เช็ค login จริงราย user (SSR gate เป็น team preview ไม่ใช่ auth): anon → เด้งไป /v2/login
  const { status: authStatus } = useV2AuthGate()
  const q = router.query
  // Planner ซื้อได้โดยไม่ล็อกอิน (lib/planner/buyer)
  const needsLogin = router.isReady && authStatus === 'anon' && !isPlannerPack(typeof q.package_code === 'string' ? q.package_code : '')
  useEffect(() => {
    if (needsLogin) window.location.replace('/v2/login')
  }, [needsLogin])
  const charge = typeof q.charge === 'string' ? q.charge : ''
  const qr = typeof q.qr === 'string' ? q.qr : ''
  const amount = typeof q.amount === 'string' ? Number(q.amount) : 0
  // #438-style — พก package_code ต่อไปยัง result/checkout ไม่งั้นเลน PromptPay จะทิ้ง package_code ทำให้
  // จองซินแส/หนังสือ/ชี่ เด้งไปหน้าสมาชิกผิดเลน และ "ขอ QR ใหม่" ตกไป checkout เปล่าที่ตั้งราคาไม่ได้.
  const packageCode = typeof q.package_code === 'string' ? q.package_code : ''
  const pkgQuery = packageCode ? `&package_code=${encodeURIComponent(packageCode)}` : ''

  if (!charge || !qr) {
    // A stale/incomplete Planner QR should never strand a guest at a blank screen. Do not mint a
    // replacement charge automatically: if someone already paid, check My Planner first.
    if (router.isReady && isPlannerPack(packageCode)) {
      return <div className="flex min-h-screen w-full flex-col items-center justify-center gap-4 bg-v3-bg-cream px-6 text-center font-ibm">
        <Head><title>เปิด QR ไม่ได้ · MuMate</title></Head>
        <h1 className="text-xl font-bold text-v3-navy">เปิด QR ชำระเงินไม่ได้</h1>
        <p>ลิงก์อาจไม่ครบ หากชำระเงินไปแล้ว ให้ตรวจสอบที่ Planner ของฉันก่อน ไม่ต้องจ่ายซ้ำ</p>
        <Link href="/planner/my" prefetch={false} className="w-full max-w-sm rounded-pill bg-v3-sapphire px-6 py-3 font-bold text-v3-lime">Planner ของฉัน</Link>
        <Link href="/planner/order" prefetch={false} className="w-full max-w-sm rounded-pill border border-v3-sapphire px-6 py-3 font-semibold text-v3-sapphire">กลับไปดูคำสั่งซื้อ</Link>
      </div>
    }
    return null
  }

  return (
    // 🔴 CENTRED, not top-aligned. Top-aligned, this screen left half a phone of empty cream below the
    // content, which on a device reads as "the page did not finish loading" — on the screen where the user
    // is waiting for a payment to complete, that is the single worst thing it could imply. Caught by looking
    // at the capture, not by any assertion: every testid was present and correct.
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-v3-bg-cream px-4 py-10">
      <Head><title>สแกนเพื่อชำระเงิน · MuMate</title></Head>
      <QrScreen
        chargeId={charge}
        qrUrl={qr}
        amountText={formatSatang(amount)}
        onApproved={() => router.replace(`/v2/shop/result?state=APPROVED&charge=${encodeURIComponent(charge)}${pkgQuery}`)}
        onNewQr={() => router.replace(isPlannerPack(packageCode) ? '/planner/order' : `/v2/shop/checkout${packageCode ? `?package_code=${encodeURIComponent(packageCode)}` : ''}`)}
        // 🔴 back NAVIGATES AND NOTHING ELSE — the charge stays payable, and its code hold releases itself
        //    within the quote TTL (lib/discount/repo.ts:104-122). Cancelling here would destroy money the
        //    user may still be about to send.
        onBack={() => router.push(isPlannerPack(packageCode) ? '/planner/order' : '/v2/shop')}
      />
    </div>
  )
}
