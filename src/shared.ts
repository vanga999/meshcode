import { z } from 'zod'
const id = z.string().uuid()
const hash = z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)
const repo = z.object({ id, name: z.string(), dir: z.string() })
export type Repo = z.infer<typeof repo>
export type Space = { id: string; name: string; repos: Repo[] }
export type Commit = {
  id: string
  parents: string[]
  title: string
  date: string
  author: string
  refs: string
}
export type History = { head: string; current: string; branches: string[]; commits: Commit[] }
export type Change = {
  path: string
  add: string
  del: string
  newFile?: boolean
  staged?: boolean
  unstaged?: boolean
}
export type Provider = 'Codex' | 'Claude Code' | 'API'
export type Config = { kind: Provider; model: string; address: string; hasKey: boolean }
export type Report = {
  id: string
  date: string
  name: string
  body: string
  source: string
  reviewer: string
}
const range = z.object({
  id,
  base: z.union([hash, z.literal('EMPTY')]),
  target: z.union([hash, z.literal('WORK')]),
})
export const config = z.object({
  kind: z.enum(['Codex', 'Claude Code', 'API']),
  model: z.string().max(200),
  address: z.string().max(1024),
})
export const requests = {
  importSkill: z.string().max(1024),
  list: z.undefined(),
  choose: z.boolean(),
  add: z.object({ name: z.string().max(100), ids: z.array(id).min(1) }),
  remove: id,
  history: z.object({ id, branch: z.string(), limit: z.number().int().max(2000) }),
  files: range,
  patch: range.extend({ file: z.string() }),
  manifests: z.object({ id, ref: hash, refresh: z.boolean().optional() }),
  imports: z.object({ id, ref: hash, refresh: z.boolean().optional() }),
  search: z.object({ id, ref: hash, term: z.string().min(2).max(120) }),
  excerpts: z.object({ id, ref: hash, term: z.string().min(2).max(120) }),
  plan: z.string().min(1).max(65000),
  settings: z.undefined(),
  save: config.extend({ key: z.string().max(4096).optional() }),
  probe: z.undefined(),
  review: z.object({ name: z.string().max(200), prompt: z.string().min(1).max(65000) }),
  cancel: z.undefined(),
  reports: z.undefined(),
  exportReport: id,
  deleteReport: id,
}
type Results = {
  imports: import('./analyzer').Scan
  manifests: import('./git').Manifest[]
  importSkill: ReturnType<typeof import('./skill-import').parseSkill> | null
  list: Space[]
  choose: Repo[]
  add: Space[]
  remove: Space[]
  history: History
  files: Change[]
  patch: string
  search: string
  excerpts: { path: string; text: string }[]
  plan: string[]
  settings: Config
  save: Config
  probe: string
  review: Report
  cancel: void
  reports: Report[]
  exportReport: void
  deleteReport: void
}
export type Call = <K extends keyof Results>(
  action: K,
  ...args: undefined extends z.infer<(typeof requests)[K]> ? [] : [z.infer<(typeof requests)[K]>]
) => Promise<Results[K]>
declare global {
  interface Window {
    mesh: Call
  }
}
