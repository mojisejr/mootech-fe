// features/course/CourseProgressCard.tsx — the course progress card with FOMO 16 (CIEL mumate-home-v3-001 slice 12).
// Figma 55755:10889 progress-card: #EAF3FF, radius 20, px 18 py 16, gap 10.
//   row 55755:10890: "เรียนไปแล้ว N จาก M บท" 14 medium + "P%" 14 semibold, #1455A4, line-height 20
//   bar 55755:10893: 8 px, white track, #1455A4 fill, fully round
//   fomo-row 55755:10895: #F6FFC4, 1 px #D6F05A, radius 14, px 12 py 10, gap 8; an 8 px #789600 dot;
//     "เรียนอีก N บทก็จบคอร์ส" 13 medium #16202D; pill #16202D, 11 bold #E1FF00, px 8 py 3
// Note 16: the row slides in once the page has loaded and gently pushes what is below; a tap opens the next lesson.
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { nextEpisode, progressFomo, progressHead, showProgress, type CourseProgressView } from './course-progress'

export function CourseProgressCard({ slug, progress }: { slug: string; progress: CourseProgressView | null | undefined }) {
  const reduce = useReducedMotion() === true
  if (!showProgress(progress)) return null
  const head = progressHead(progress)
  const fomo = progressFomo(progress)
  const next = nextEpisode(progress)
  return (
    <section data-testid="course-progress" className="flex w-full flex-col gap-2.5 rounded-[20px] bg-[#EAF3FF] px-[18px] py-4">
      <div className="flex w-full items-center text-[14px] leading-5 text-[#1455A4]">
        <p className="min-w-0 flex-1 font-medium">{head.text}</p>
        <p className="shrink-0 font-semibold">{head.percent}%</p>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-white" aria-hidden>
        <div className="h-2 rounded-full bg-[#1455A4]" style={{ width: `${head.percent}%` }} />
      </div>
      {next ? (
        <motion.div
          initial={reduce ? false : { height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1], delay: 0.25 }}
          className="w-full overflow-hidden"
        >
          <Link
            href={`/course/${slug}/${next}`}
            data-testid="course-progress-fomo"
            className="flex w-full items-center gap-2 rounded-[14px] border border-[#D6F05A] bg-[#F6FFC4] px-3 py-2.5"
          >
            <span aria-hidden className="size-2 shrink-0 rounded-full bg-[#789600]" />
            <span className="min-w-0 flex-1 text-[13px] font-medium leading-normal text-[#16202D]">{fomo.line}</span>
            {fomo.pill ? (
              <span className="shrink-0 rounded-full bg-[#16202D] px-2 py-[3px] text-[11px] font-bold leading-normal text-[#E1FF00]">{fomo.pill}</span>
            ) : null}
          </Link>
        </motion.div>
      ) : null}
    </section>
  )
}
