// features/v2-notifications/NotificationCentreScreen.tsx — การแจ้งเตือน (CIEL mumate-home-v3-001 slice 18).
// Figma noti-01 (55726:3541): header "การแจ้งเตือน" + "อ่านทั้งหมด" (12 #1455A4); tabs (pill px16 py8 · 13px ·
// selected #1455A4 bold white · others #EAF3FF medium #1455A4); day headings (13 bold #8C97A3); cards (white,
// border #E6E1DD, r18, dividers #EEF0F2); rows px16 py14 gap12: 40px avatar (friend) or r14 tile with an emoji
// (calendar), title 14 medium #22303F, sub 12 #8C97A3, time 11 #B4BCC4; unread rows #F6FAFF.
// slice 33: a friend request carries its own buttons (FriendRequestRow) and is not a link; a declined one fades.
import Head from 'next/head'
import Image from 'next/image'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { SkyBackdrop, SkyHeader } from '@/features/v2-profile/components/kit'
import { ACCOUNT_ICON, CALENDAR_ICON, byTab, groupByDay, isRequest, isUnread, parseCentre, tabCounts, timeLabel, type CentreView, type Tab } from './centre'
import { FriendRequestActions } from './FriendRequestRow'

function Icon({ item }: { item: CentreView }) {
  if (item.group !== 'friend') {
    const c = item.group === 'account' ? ACCOUNT_ICON : CALENDAR_ICON[item.kind === 'caution_day' ? 'caution_day' : 'good_day']
    return <span aria-hidden className="grid size-10 flex-none place-items-center rounded-[14px] text-[18px]" style={{ backgroundColor: c.bg }}>{c.emoji}</span>
  }
  return (
    <span className="relative grid size-10 flex-none place-items-center overflow-hidden rounded-full bg-[#1455A4] text-[15px] font-bold text-white">
      {item.pictureUrl ? <Image src={item.pictureUrl} alt="" fill sizes="40px" style={{ objectFit: 'cover' }} /> : (item.name || '?').charAt(0)}
    </span>
  )
}

export function NotificationCentreScreen() {
  const [data, setData] = useState<{ items: CentreView[]; readAt: string | null } | null>(null)
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState<Tab>('all')
  const [now, setNow] = useState(() => new Date())

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const r = await fetch('/api/v2/notifications', { credentials: 'same-origin' })
      const parsed = r.ok ? parseCentre(await r.json().catch(() => null)) : null
      if (parsed) { setData(parsed); setNow(new Date()) } else setFailed(true)
    } catch {
      setFailed(true)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const readAll = async () => {
    try {
      const r = await fetch('/api/v2/notifications/read', { method: 'POST', credentials: 'same-origin' })
      if (r.ok && data) setData({ ...data, readAt: new Date().toISOString() })
    } catch { /* stays unread */ }
  }

  const counts = data ? tabCounts(data.items) : { all: 0, friend: 0, calendar: 0 }
  const tabs: Array<{ key: Tab; label: string }> = [
    { key: 'all', label: 'ทั้งหมด' },
    { key: 'friend', label: counts.friend ? `เพื่อน ${counts.friend}` : 'เพื่อน' },
    { key: 'calendar', label: counts.calendar ? `ปฏิทิน ${counts.calendar}` : 'ปฏิทิน' },
  ]
  const groups = data ? groupByDay(byTab(data.items, tab), now) : []

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-white font-ibm" data-testid="notif-centre">
      <Head><title>การแจ้งเตือน · MuMate</title></Head>
      <SkyBackdrop height={220} />
      <div className="px-4">
      <SkyHeader title="การแจ้งเตือน" testId="notif-centre"
        right={data && data.items.some((i) => isUnread(i, data.readAt))
          ? <button type="button" onClick={() => void readAll()} data-testid="notif-centre-readall" className="text-[12px] font-medium text-[#1455A4]">อ่านทั้งหมด</button>
          : null} />
      </div>
      <main className="relative z-10 mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-24 pt-3">
        <div className="flex gap-2" role="tablist">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} data-testid={`notif-tab-${t.key}`}
              className={`rounded-full px-4 py-2 text-[13px] ${tab === t.key ? 'bg-[#1455A4] font-bold text-white' : 'bg-[#EAF3FF] font-medium text-[#1455A4]'}`}>
              {t.label}
            </button>
          ))}
        </div>

        <Link href="/v2/calendar/notifications" data-testid="notif-centre-saved"
          className="flex items-center justify-between rounded-[18px] border border-[#E6E1DD] bg-white px-4 py-3 text-[14px] font-medium text-[#22303F]">
          <span>ฤกษ์ที่บันทึกไว้</span><span aria-hidden className="text-[#8C97A3]">›</span>
        </Link>

        {failed && (
          <div className="rounded-[18px] border border-[#E6E1DD] bg-white p-5 text-center" data-testid="notif-centre-error">
            <p className="text-[14px] font-bold text-[#22303F]">โหลดการแจ้งเตือนไม่สำเร็จ</p>
            <button type="button" onClick={() => void load()} className="mt-3 text-[13px] font-bold text-[#1455A4]">ลองใหม่</button>
          </div>
        )}
        {data && groups.length === 0 && (
          <p className="py-10 text-center text-[13px] text-[#8C97A3]" data-testid="notif-centre-empty">ยังไม่มีการแจ้งเตือน</p>
        )}

        {groups.map((g) => (
          <section key={g.label} className="flex flex-col gap-2">
            <h2 className="text-[13px] font-bold text-[#8C97A3]">{g.label}</h2>
            <ul className="overflow-hidden rounded-[18px] border border-[#E6E1DD] bg-white">
              {g.items.map((i, n) => (
                <li key={i.id} className={n > 0 ? 'border-t border-[#EEF0F2]' : ''}>
                  {isRequest(i) ? (
                  <div data-testid={`notif-item-${i.id}`} data-unread={isUnread(i, data!.readAt) ? 'true' : 'false'}
                    className={`flex items-start gap-3 px-4 py-3.5 ${isUnread(i, data!.readAt) ? 'bg-[#F6FAFF]' : 'bg-white'}`}>
                    <span className={i.kind === 'friend_declined' ? 'opacity-50' : ''}><Icon item={i} /></span>
                    <span className="min-w-0 flex-1">
                      <span className={`block ${i.kind === 'friend_declined' ? 'opacity-50' : ''}`}>
                        <span className="block text-[14px] font-medium leading-5 text-[#22303F]">{i.title}</span>
                        <span className="mt-[3px] block text-[12px] leading-[18px] text-[#8C97A3]">{i.body}</span>
                      </span>
                      <FriendRequestActions item={i} onChanged={load} />
                    </span>
                    <span className="flex-none text-[11px] text-[#B4BCC4]">{timeLabel(i.at, now)}</span>
                  </div>
                  ) : (
                  <Link href={i.url} data-testid={`notif-item-${i.id}`} data-unread={isUnread(i, data!.readAt) ? 'true' : 'false'}
                    className={`flex items-start gap-3 px-4 py-3.5 ${isUnread(i, data!.readAt) ? 'bg-[#F6FAFF]' : 'bg-white'}`}>
                    <Icon item={i} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-medium leading-5 text-[#22303F]">{i.title}</span>
                      {i.body ? <span className="mt-[3px] block text-[12px] leading-[18px] text-[#8C97A3]">{i.body}</span> : null}
                    </span>
                    <span className="flex-none text-[11px] text-[#B4BCC4]">{timeLabel(i.at, now)}</span>
                  </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </div>
  )
}
