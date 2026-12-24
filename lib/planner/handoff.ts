// Short-lived server-only receipt handoff. Raw bearer is never stored in JavaScript-accessible storage.
import { createCipheriv,createDecipheriv,createHash,randomBytes } from 'node:crypto'
export type Handoff = {t:string;action:'save'|'redeem';exp:number}
const key=(secret:string)=>createHash('sha256').update('planner-handoff:v1:'+secret).digest()
export function sealHandoff(v:Handoff,secret:string):string {
 const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key(secret),iv)
 const enc=Buffer.concat([cipher.update(JSON.stringify(v),'utf8'),cipher.final()])
 return Buffer.concat([iv,cipher.getAuthTag(),enc]).toString('base64url')
}
export function openHandoff(value:string|undefined,secret:string,now=Date.now()):Handoff|null {
 if(!value||!secret)return null
 try{
  const b=Buffer.from(value,'base64url'),d=createDecipheriv('aes-256-gcm',key(secret),b.subarray(0,12))
  d.setAuthTag(b.subarray(12,28))
  const v=JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8')) as Handoff
  return /^[\w-]{32}$/.test(v.t)&&['save','redeem'].includes(v.action)&&typeof v.exp==='number'&&v.exp>now?v:null
 }catch{return null}
}
