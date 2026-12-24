import { beforeEach, describe, expect, it, vi } from 'vitest'
const h=vi.hoisted(()=>({who:{ok:true,userId:'11111111-1111-4111-8111-111111111111'} as any,paid:true,tier:false as boolean|null,rows:[] as any[],upstream:vi.fn(),execute:vi.fn(),select:vi.fn()}))
vi.mock('@/lib/v2/resolve-user',()=>({resolveSignedSessionUserId:async()=>h.who,resolveRouteMember:async()=>h.who}))
vi.mock('@/lib/v2/subscription',()=>({resolveSubscription:async()=>({isPaid:h.tier})}))
vi.mock('@/lib/planner/repo',()=>({orderByToken:async()=>({paid:h.paid,order:{id:'test',packageCode:'PLANNER_2027'}}),ensureMemberCode:async()=>'TEST-CODE'}))
vi.mock('@/lib/bazi/fetch',()=>({baziFetch:h.upstream}))
vi.mock('@/lib/db',()=>({db:{execute:h.execute,select:h.select}}))
vi.mock('@/lib/planner/buyer',()=>({claimGuestOrder:vi.fn()}))
import claim from '@/pages/api/v2/planner/claim'
import {claimGuestOrder} from '@/lib/planner/buyer'
import redeem from '@/pages/api/v2/planner/redeem'
import handoff from '@/pages/api/v2/planner/handoff'
import { getServerSideProps as resume } from '@/pages/planner/resume'
import recover from '@/pages/api/ops/planner'
import { signMemberSeal } from '@/lib/auth/member-seal'
const t='A'.repeat(32)
const call=async(handler:any,body:any,cookies={})=>{
 const r:any={statusCode:0,payload:undefined,setHeader:vi.fn(),status(n:number){this.statusCode=n;return this},json(j:any){this.payload=j;return this}}
 await handler({method:'POST',body,cookies},r);return r
}
const confirm=(token=t)=>({t:token,confirm:true,challenge:signMemberSeal({u:h.who.userId,exp:Math.floor(Date.now()/1000)+60},'planner-redeem:'+token+':test-secret')})
beforeEach(()=>{
 vi.stubEnv('PLANNER_ONE_CLICK_ENABLED','1');vi.stubEnv('NEXTAUTH_SECRET','test-secret');vi.stubEnv('OPS_DASHBOARD_KEY','test-ops-key')
 h.who={ok:true,userId:'11111111-1111-4111-8111-111111111111'};h.paid=true;h.tier=false;h.rows=[]
 h.upstream.mockReset().mockResolvedValue({status:200,json:async()=>({ok:true})})
 h.execute.mockReset()
 h.select.mockReset().mockImplementation(()=>({from:()=>({where:()=>({limit:async()=>h.rows})})}))
})
describe('Planner one-click redemption',()=>{
 it('default deployment fails closed',async()=>{vi.stubEnv('PLANNER_ONE_CLICK_ENABLED','');expect((await call(redeem,confirm())).statusCode).toBe(503);expect(h.upstream).not.toHaveBeenCalled()})
 it('refuses unpaid or absent confirmation without engine',async()=>{
  expect((await call(redeem,{t})).statusCode).toBe(400)
  h.paid=false;expect((await call(redeem,confirm())).statusCode).toBe(404)
  expect(h.upstream).not.toHaveBeenCalled()
 })
 it('refuses active or unknown membership and pending membership charge',async()=>{
  for(const tier of [true,null]){h.tier=tier;expect((await call(redeem,confirm())).statusCode).toBe(409)}
  h.tier=false;h.rows=[{id:'pending'}];expect((await call(redeem,confirm())).statusCode).toBe(409)
  expect(h.upstream).not.toHaveBeenCalled()
 })
 it('preview is non-redeeming and binds confirmation to account',async()=>{
  h.rows=[{name:'Synthetic'}]
  const p=await call(redeem,{action:'preview',t})
  expect(p.payload.account).toContain('S•••')
  expect(p.payload.days).toBe(30)
  expect(h.upstream).not.toHaveBeenCalled()
  h.who.userId='22222222-2222-4222-8222-222222222222'
  expect((await call(redeem,{t,confirm:true,challenge:p.payload.challenge})).statusCode).toBe(400)
 })
 it('serializes simultaneous distinct direct coupons in one process',async()=>{
  let finish!:()=>void, entered!:()=>void
  const started=new Promise<void>(r=>{entered=r})
  h.upstream.mockImplementation(async()=>{entered();await new Promise<void>(r=>{finish=r});return {status:200,json:async()=>({ok:true})}})
  const a=call(redeem,confirm())
  await started
  expect((await call(redeem,confirm('B'.repeat(32)))).statusCode).toBe(409)
  finish();expect((await a).payload.ok).toBe(true);expect(h.upstream).toHaveBeenCalledTimes(1)
 })
})
describe('receipt login handoff',()=>{
 it('mismatched signed account refuses bearer claim before transfer',async()=>{
  h.who={ok:false,status:409,body:{reason:'identity'}}
  expect((await call(claim,{t})).statusCode).toBe(409)
  expect(claimGuestOrder).not.toHaveBeenCalled()
 })
 it('uses encrypted HttpOnly scoped cookie and one server redirect, fails closed on refund',async()=>{
  const x=await call(handoff,{t,action:'save'})
  const cookie=x.setHeader.mock.calls.find((c:any)=>c[0]==='Set-Cookie')[1] as string
  expect(cookie).toContain('HttpOnly')
  expect(cookie).toContain('Path=/planner/resume')
  expect(cookie).not.toContain(t)
  const value=cookie.split(';')[0].split('=')[1]
  const ctx:any={req:{cookies:{'mumate.planner-handoff':value}},res:{setHeader:vi.fn()}}
  expect(await resume(ctx)).toEqual({redirect:{destination:'/planner/o/'+t+'?save=1',permanent:false}})
  expect(ctx.res.setHeader.mock.calls.some((c:any)=>String(c[1]).includes('Max-Age=0'))).toBe(true)
  h.paid=false
  expect(await resume(ctx)).toEqual({props:{}})
 })
})
describe('shared support recovery',()=>{
 const cookies={ops_access:'test-ops-key'}
 const body={action:'recover',query:'ORDER123',verified:true,evidence:'payment_receipt_checked'}
 it('rejects forged staff id or bad key and unverified claim',async()=>{
  expect((await call(recover,body,{ops_access:'wrong',ops_user:'fake'})).statusCode).toBe(401)
  expect((await call(recover,{...body,verified:false},cookies)).statusCode).toBe(400)
  expect(h.execute).not.toHaveBeenCalled()
 })
 it('masks search, never discloses raw token, rejects unpaid',async()=>{
  h.execute.mockResolvedValue([{id:'synthetic',reference:'ORDER123',email:'a@example.test',status:'READY',amount:79000,paid:false,token:t}])
  const s=await call(recover,{action:'search',query:'a@example.test'},cookies)
  expect(s.payload.orders[0]).toEqual({reference:'ORDER123',email:'•••@example.test',status:'READY',amount:79000,paid:false})
  expect((await call(recover,body,cookies)).statusCode).toBe(404)
 })
 it('returns token only after paid recheck and written audit, no token in response on audit failure',async()=>{
  h.execute.mockResolvedValueOnce([{id:'synthetic',reference:'ORDER123',userId:'synthetic',email:'a@example.test',status:'READY',amount:79000,paid:true,token:t}]).mockResolvedValueOnce([])
  const r=await call(recover,body,cookies)
  expect(r.payload.path).toBe('/planner/o/'+t);expect(h.execute).toHaveBeenCalledTimes(2)
  h.execute.mockResolvedValueOnce([{paid:true,token:t}]).mockRejectedValueOnce(new Error('audit failed'))
  await expect(call(recover,body,cookies)).rejects.toThrow('audit failed')
 })
})
