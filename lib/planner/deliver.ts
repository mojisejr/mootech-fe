// lib/planner/deliver.ts — ส่งเมล 1 ฉบับแบบนับโควตา (ใช้ทั้งตอนเล่มเสร็จและตอนลูกค้ากดส่งซ้ำ).
import { ensureMemberCode, releaseEmail, reserveEmail, type PlannerOrder } from './repo'
import { sendPlannerEmail } from './email'

export async function deliverEmail(order: PlannerOrder): Promise<'SENT' | 'WAIT' | 'FAILED'> {
  if (!(await reserveEmail(order.id))) return 'WAIT'
  if (await sendPlannerEmail(order, await ensureMemberCode(order.id))) return 'SENT'
  await releaseEmail(order.id)
  return 'FAILED'
}
