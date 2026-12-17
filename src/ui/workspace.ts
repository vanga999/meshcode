import type { Repo, History, Change } from '../shared'
export type Row = {
  repo: Repo
  log?: History
  error?: string
  mode: 'Review' | 'Context' | 'Exclude'
  branch: string
  base: string
  target: string
  files?: Change[]
  issue?: string
}
export type Snapshot = { name: string; refs: Record<string, string> }
export const short = (s: string) => s.slice(0, 8)
export async function fetchRow(repo: Repo, branch = 'HEAD', limit = 150): Promise<Row> {
  try {
    const log = await window.mesh('history', { id: repo.id, branch, limit })
    const c = log.commits[0]
    return { repo, log, branch, mode: 'Review', base: c?.parents[0] || 'EMPTY', target: c?.id || 'WORK' }
  } catch (e) {
    return { repo, error: String(e), mode: 'Exclude', branch, base: '', target: '' }
  }
}
export function loaded(row: Row): Promise<Row> {
  if (!row.log || row.mode === 'Exclude')
    return Promise.resolve({ ...row, files: undefined, issue: undefined })
  return window
    .mesh('files', range(row))
    .then((files) => ({ ...row, files, issue: undefined }))
    .catch((e) => ({ ...row, issue: String(e), files: undefined }))
}
export const range = (r: Row) => ({ id: r.repo.id, base: r.base, target: r.target })
export function revisions(r: Row, base = false) {
  const refs = new Map<string, string>()
  if (base) refs.set('EMPTY', '∅')
  else refs.set('WORK', 'Working tree')
  if (r.log?.head) refs.set(r.log.head, 'HEAD · ' + short(r.log.head))
  for (const c of r.log?.commits ?? [])
    if (!refs.has(c.id)) refs.set(c.id, short(c.id) + ' · ' + c.title.slice(0, 48))
  const id = base ? r.base : r.target
  if (!refs.has(id)) refs.set(id, short(id))
  return [...refs]
}
export function lanes(log: History) {
  const pending: string[] = []
  return log.commits.map((c) => {
    const incoming = pending.includes(c.id)
    if (!incoming) pending.push(c.id)
    const before = [...pending],
      lane = before.indexOf(c.id)
    pending.splice(lane, 1, ...c.parents.filter((id) => !pending.includes(id)))
    const lines = before.flatMap((id, i) =>
      (id === c.id ? c.parents : [id]).map((p) => [i, pending.indexOf(p)]),
    )
    return { lane, incoming, lines, width: Math.max(before.length, pending.length) }
  })
}
export const allowed = (path: string) =>
  !/(^|\/)(\.env|\.ssh|\.npmrc|\.netrc|\.pypirc|id_rsa|id_ed25519)|secret|credential|private[-_]?key|\.(pem|p12|pfx|key|jks|lock|png|jpg|gif|pdf|zip)$/i.test(
    path,
  )
export function clean(s: string) {
  return s
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g, '[redacted]')
    .replace(/(?:password|api.?key|access.?token|authorization|secret)["']?\s*[:=].*/gi, '[redacted]')
    .replace(/(?:sk-|gh[pousr]_)[\w-]{16,}/g, '[redacted]')
}
export async function find(rows: Row[], term: string) {
  return (
    await Promise.all(
      rows
        .filter((r) => r.mode !== 'Exclude' && r.log)
        .map(async (r) => {
          const ref = r.target === 'WORK' ? r.log!.head : r.target
          if (!ref) return r.repo.name + ' · no commit'
          try {
            const hits = await window.mesh('search', { id: r.repo.id, ref, term })
            return (
              r.repo.name +
              ' @ ' +
              ref +
              '\n' +
              clean(
                hits
                  .split('\n')
                  .filter((l) => allowed(l.split(':')[0]))
                  .join('\n') || '—',
              )
            )
          } catch {
            return r.repo.name + ' · search unavailable'
          }
        }),
    )
  ).join('\n\n')
}
