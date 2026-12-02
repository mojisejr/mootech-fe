// features/course/CourseDoneScreen.tsx — the course-finished screen (CIEL mumate-home-v3-001 slice 15).
// Figma lc-06 (55745:327): sky over cream; top bar "กลับหน้าบทเรียน" (20 bold #22303F) back to the course;
// card #1455A4 r22 · pt32 px16 pb24 · gap28: heading 24 bold/32 #E1FF00 centred, illustration 200:116 r14,
// stats (label 15 white · value 16 bold white); sticky footer pt14 px16 pb28 with "แชร์ว่าเรียนจบ รับ +10 QI"
// (#1455A4, 16 bold #E1FF00, full pill) and "กลับไปทบทวนบทเรียนได้ตลอด" (9px #9FB8D4).
// Shown only when every episode is learned; otherwise it sends the member back to the course.
import Head from 'next/head'
import Image from 'next/image'
import { useRouter } from 'next/router'
import { useEffect, useRef, useState } from 'react'
import { SkyBackdrop, SkyHeader } from '@/features/v2-profile/components/kit'
import { useCourse } from './useCourse'
import { useCourseProgress } from './useCourseProgress'
import { DONE_FOOTNOTE, DONE_HEADING, DONE_SHARE_LABEL, doneStats, isFinished } from './course-done'
import { shareAsInvite } from '@/lib/v2/share-invite'
import { shareNote } from '@/features/v2-home/fortune-share'
import { COURSES, type CourseSlug } from '@/lib/course/content'

const DONE_IMAGE: Record<string, string> = { calendar: '/images/course/done/calendar.jpg', 'life-matrix': '/images/course/done/calendar.jpg' }

export function CourseDoneScreen({ slug }: { slug: CourseSlug }) {
  const router = useRouter()
  const course = COURSES[slug]
  const s = useCourse(slug)
  const progress = useCourseProgress(slug, s.status === 'ok' && s.loggedIn)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const earned = useRef<{ awarded?: boolean; capped?: boolean; earnedQi?: number } | null>(null)
  const back = `/course/${slug}`

  // not finished (or not signed in) → back to the course, never a finished screen on a guess
  useEffect(() => {
    if (s.status === 'ok' && !s.loggedIn) void router.replace(back)
    if (progress && !isFinished(progress)) void router.replace(back)
  }, [s, progress, router, back])

  const onShare = async () => {
    if (busy) return
    setBusy(true)
    setNote('')
    try {
      if (!earned.current) {
        try {
          const r = await fetch('/api/qi-earn', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'share' }) })
          const j = (r.ok ? await r.json().catch(() => null) : null) as { awarded?: boolean; capped?: boolean; earnedQi?: number } | null
          if (j && (j.awarded || j.capped)) earned.current = j
        } catch { /* share anyway */ }
      }
      const [a, b] = DONE_HEADING[slug] ?? ['ยินดีด้วย', `เรียนจบ ${course.name}`]
      const result = await shareAsInvite({ title: `${a} ${b}`, text: `ฉันเรียนจบคอร์ส ${course.name} กับ Mumate แล้ว` })
      setNote(shareNote(earned.current, result))
      if (earned.current?.awarded) earned.current = { capped: true }
    } finally {
      setBusy(false)
    }
  }

  const [line1, line2] = DONE_HEADING[slug] ?? ['ยินดีด้วย', `คุณเรียนจบ ${course.name} แล้ว`]
  const ready = isFinished(progress)
  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#FAF7F4] font-ibm" data-testid="course-done">
      <Head><title>เรียนจบแล้ว · {course.name} | Mumate</title></Head>
      <SkyBackdrop />
      <SkyHeader title="กลับหน้าบทเรียน" backHref={back} testId="course-done" />
      <main className="relative z-10 mx-auto flex w-full max-w-md flex-col px-4 pb-40 pt-3">
        {ready ? (
          <section data-testid="course-done-card" className="flex flex-col gap-7 rounded-[22px] bg-[#1455A4] px-4 pb-6 pt-8">
            <h1 className="text-center text-[24px] font-bold leading-8 text-[#E1FF00]">
              {line1}<br />{line2}
            </h1>
            <div className="relative w-full overflow-hidden rounded-[14px]" style={{ aspectRatio: '200 / 116' }}>
              <Image src={DONE_IMAGE[slug]} alt="" fill sizes="(max-width: 448px) 90vw, 400px" style={{ objectFit: 'cover' }} />
            </div>
            <div className="flex justify-center gap-[3px]" data-testid="course-done-stats">
              {doneStats(progress).map((st) => (
                <div key={st.label} className="flex flex-1 flex-col items-center gap-1 text-white">
                  <span className="text-[15px] leading-6">{st.label}</span>
                  <span className="text-[16px] font-bold leading-6">{st.value}</span>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <div className="h-[420px] animate-pulse rounded-[22px] bg-[#1455A4]/20" aria-hidden />
        )}
      </main>
      {ready ? (
        <footer className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-md px-4 pb-7 pt-3.5">
          <button type="button" onClick={() => void onShare()} disabled={busy} data-testid="course-done-share"
            className="grid w-full place-items-center rounded-full bg-[#1455A4] py-4 text-[16px] font-bold text-[#E1FF00] disabled:opacity-60">
            {DONE_SHARE_LABEL}
          </button>
          {note ? <p role="status" className="mt-2 text-center text-[12px] font-medium text-[#1455A4]">{note}</p> : null}
          <p className="mt-2.5 text-center text-[9px] text-[#9FB8D4]">{DONE_FOOTNOTE}</p>
        </footer>
      ) : null}
    </div>
  )
}
