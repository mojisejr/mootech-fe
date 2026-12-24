import Head from 'next/head'
import type { GetServerSideProps } from 'next'
import { openHandoff } from '@/lib/planner/handoff'
import { orderByToken } from '@/lib/planner/repo'
import { isSecureDeploy } from '@/lib/auth/liff-carry'
// Full server navigation. No raw bearer in localStorage, browser JS response or login-route URLs.
export const getServerSideProps:GetServerSideProps=async(ctx)=>{
 ctx.res.setHeader('Cache-Control','no-store')
 ctx.res.setHeader('Referrer-Policy','no-referrer')
 ctx.res.setHeader('Set-Cookie',['mumate.planner-handoff=','Path=/planner/resume','Max-Age=0','HttpOnly','SameSite=Lax',...(isSecureDeploy()?['Secure']:[])].join('; '))
 const v=openHandoff(ctx.req.cookies['mumate.planner-handoff'],process.env.NEXTAUTH_SECRET||'')
 if(!v||!(await orderByToken(v.t))?.paid) return {props:{}}
 return {redirect:{destination:'/planner/o/'+v.t+'?'+v.action+'=1',permanent:false}}
}
export default function ResumePlanner(){
 return <main className="mx-auto max-w-md p-6 font-ibm">
 <Head><title>กลับไปที่ Planner · Mumate</title><meta name="robots" content="noindex"/><meta name="referrer" content="no-referrer"/></Head>
 <p>ลิงก์กลับหมดอายุหรือไม่พบคำสั่งซื้อ กรุณาเปิดลิงก์ส่วนตัวหรือ Planner ของฉัน</p><button onClick={()=>window.location.replace('/planner/my')}>Planner ของฉัน</button>
 </main>
}
