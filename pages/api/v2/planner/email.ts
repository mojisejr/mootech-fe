// Retired Planner-only mail route. Old clients cannot trigger delivery.
import type { NextApiRequest, NextApiResponse } from 'next'
export default function handler(_req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  return res.status(410).json({ error: 'Planner is delivered on the website' })
}
