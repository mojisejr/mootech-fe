// /course/[slug]/done — the course-finished screen (CIEL mumate-home-v3-001 slice 15). Glue only.
import { useRouter } from 'next/router'
import { CourseDoneScreen } from '@/features/course/CourseDoneScreen'
import { isCourseSlug } from '@/lib/course/content'

export default function CourseDonePage() {
  const router = useRouter()
  const slug = String(router.query.slug ?? '')
  return isCourseSlug(slug) ? <CourseDoneScreen slug={slug} /> : null
}
