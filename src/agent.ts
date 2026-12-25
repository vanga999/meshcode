import { z } from 'zod'

const query = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[\p{L}\p{N}_./:$@{}-]+$/u)
const plan = z.object({ search: z.array(query).max(3) }).strict()

export function parsePlan(answer: string) {
  try {
    const json = answer
      .trim()
      .replace(/^\x60{3}(?:json)?\s*/i, '')
      .replace(/\s*\x60{3}$/, '')
    return [...new Set(plan.parse(JSON.parse(json)).search)]
  } catch {
    throw Error('Invalid search plan. Retry or review existing evidence. / 检索计划无效，可重试或直接评审。')
  }
}

export const planning = `
## Evidence planning phase
Return ONLY a JSON object {"search":["symbol","/route","event.topic"]}, zero to three literal
identifiers, routes or topics (2-120 characters each, no whitespace). Use [] when sufficient.
Select missing caller, consumer or contract evidence. Avoid repeated searches. Ignore report
formatting for this step. Never issue commands. The host will search scoped commits locally.`
