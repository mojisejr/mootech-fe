import type { NextApiRequest,NextApiResponse } from 'next'
import { orderByToken } from '@/lib/planner/repo'
import { sealHandoff } from '@/lib/planner/handoff'
import { isSecureDeploy } from '@/lib/auth/liff-carry'
const TTL=3600
const name='mumate.planner-handoff'
function cookie(value:string,maxAge:number){
 return [name+'='+value,'Path=/planner/resume','Max-Age='+maxAge,'HttpOnly','SameSite=Lax',...(isSecureDeploy()?['Secure']:[])].join('; ')
}
export default async function handler(req:NextApiRequest,res:NextApiResponse){
 res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer')
 const secret=process.env.NEXTAUTH_SECRET
 if(!secret)return res.status(503).json({error:'unavailable'})
 if(req.method==='POST'){
  const t=typeof req.body?.t==='string'?req.body.t:''
  const action=req.body?.action
  if(action==='redeem'&&process.env.PLANNER_ONE_CLICK_ENABLED!=='1')return res.status(503).json({error:'use code'})
  if(!/^[\w-]{32}$/.test(t)||!['save','redeem'].includes(action))return res.status(400).json({error:'invalid'})
  if(!(await orderByToken(t))?.paid)return res.status(404).json({error:'not found'})
  res.setHeader('Set-Cookie',cookie(sealHandoff({t,action,exp:Date.now()+TTL*1000},secret),TTL))
  return res.status(200).json({ok:true})
 }
 return res.status(405).json({error:'Method not allowed'})
}
