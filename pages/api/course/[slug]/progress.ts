// /api/course/<slug>/progress — this member's lessons learned on a course (FOMO 16, CIEL mumate-home-v3-001 slice 12).
//   GET            → { learned: number[], total, reward: number | null }
//   POST { ep }    → records that episode as learned (the player calls it at 90% or the end), then answers as GET;
//                    when that makes the course complete, the server pays the engine's course_done_<slug> once.
// Signed-in members only. An episode the member may not watch (a paid episode without access) is refused, so the
// count and the reward can only come from episodes actually opened.
import type { NextApiRequest, NextApiResponse } from 'next'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { COURSES, isCourseSlug } from '@/lib/course/content'
import { courseAccessFor } from '@/lib/course/access'
import { payCourseReward, readLearned, recordLearned, rewardAmount, totalEpisodes } from '@/lib/course/progress'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'method not allowed' })
  }
  const raw = req.query.slug
  const slug = String(Array.isArray(raw) ? raw[0] : raw ?? '')
  if (!isCourseSlug(slug)) return res.status(404).json({ error: 'not found' })
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  const total = totalEpisodes(slug)
  try {
    let paid: { awarded: boolean } | null = null
    if (req.method === 'POST') {
      const ep = Number((req.body as { ep?: unknown } | null)?.ep)
      const meta = COURSES[slug].episodes.find((e) => e.ep === ep)
      if (!Number.isInteger(ep) || !meta) return res.status(400).json({ error: 'bad episode' })
      if (!meta.free) {
        const { access } = await courseAccessFor(slug, who.userId)
        if (!access) return res.status(403).json({ error: 'no access' })
      }
      await recordLearned(who.userId, slug, ep)
      const learned = await readLearned(who.userId, slug)
      if (new Set(learned).size >= total) paid = await payCourseReward(who.userId, slug)
      return res.status(200).json({ learned, total, reward: await rewardAmount(slug), ...(paid ? { awarded: paid.awarded } : null) })
    }
    const learned = await readLearned(who.userId, slug)
    res.setHeader('Cache-Control', 'private, no-store')
    return res.status(200).json({ learned, total, reward: await rewardAmount(slug) })
  } catch (e) {
    console.error('[course][progress] failed:', e)
    return res.status(503).json({ error: 'unavailable' })
  }
}
