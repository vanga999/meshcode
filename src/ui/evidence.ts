import { allowed, clean, range, type Row } from './workspace.ts'
import type { Graph } from './dependencies.ts'

export function priority(path: string) {
  if (/lock\.ya?ml$|package-lock\.json$|\.min\.|\.generated\.|\.sum$/i.test(path)) return 4
  if (/\.(md|txt|rst)$/i.test(path)) return 3
  if (/(^|\/)(__tests__|tests?|spec)\/|[._](test|spec)\.|Test\.java$/i.test(path)) return 2
  if (/^scripts\//.test(path)) return 1
  if (/\.(json|ya?ml|toml|xml|properties)$/i.test(path)) return 1
  return 0
}

function identifiers(text: string) {
  const names: string[] = []
  for (const m of text.matchAll(
    /\b(?:function|func|class|interface|const|let|def|type|enum)\s+(\w{3,})|\b([A-Za-z_]\w{4,})\s*\(/g,
  )) {
    if (text[m.index - 1] === '@') continue
    const name = m[1] || m[2]
    if (
      !/^(return|catch|switch|function|constructor|require|import|export|async|await|throw|while)$/.test(name)
    )
      names.push(name)
  }
  return [...new Set(names)]
}

function clues(text: string) {
  const lines = text.split('\n').filter((l) => /^[+-][^+-]/.test(l))
  const routes: string[] = [],
    fields: string[] = []
  for (const line of text.split('\n').filter((l) => /^[ +\-]/.test(l) && !/^(---|\+\+\+)/.test(l))) {
    for (const m of line.matchAll(/["'`]([\w./:-]{3,120})["'`]/g)) {
      const http =
        /\b(router|app|http|axios|fetch|get|post|put|delete|patch|route|path)\b|Mapping|Controller/i.test(
          line,
        )
      if ((m[1].startsWith('/') && http) || /topic|publish|subscribe|send\(|kafka|listener/i.test(line))
        routes.push(m[1])
    }
    if (!/^[+-]/.test(line)) continue
    for (const m of line.matchAll(/\b([a-zA-Z_]\w{3,})["']?\s*:/g)) fields.push(m[1])
  }
  return { routes, fields, names: identifiers(lines.join('\n')) }
}

export function scopeFor(rows: Row[]) {
  return rows
    .filter((r) => r.mode !== 'Exclude')
    .map((r) => ({
      id: r.repo.id,
      name: r.repo.name,
      ref: r.target === 'WORK' ? r.log?.head : r.target,
      context: r.mode === 'Context',
    }))
    .sort((a, b) => Number(b.context) - Number(a.context) || a.id.localeCompare(b.id))
}
export type Scope = ReturnType<typeof scopeFor>

function roundRobin<T>(lists: T[][]) {
  const result: T[] = []
  for (let i = 0; lists.some((l) => i < l.length); i++)
    for (const list of lists) if (i < list.length) result.push(list[i])
  return result
}

export async function trace(scope: Scope, terms: string[], limit: number, signal?: AbortSignal) {
  const groups: string[][] = []
  const follow: string[] = []
  const seen = new Set<string>()
  const queries = [...new Set(terms.filter((t) => t.length >= 2 && t.length <= 120))].slice(0, 4)
  // Give every repository a turn before spending the remaining space on more hits.
  for (const repo of scope) {
    const results: string[][] = []
    for (const term of queries) {
      signal?.throwIfAborted()
      if (!repo.ref) {
        results.push([repo.name + ' · no commit'])
        break
      }
      try {
        const hits = await window.mesh('excerpts', { id: repo.id, ref: repo.ref, term })
        const blocks: string[] = []
        for (const hit of hits
          .filter((h) => allowed(h.path))
          .sort((a, b) => priority(a.path) - priority(b.path))) {
          const text = clean(hit.text)
          const key = repo.id + '\0' + hit.path + '\0' + text
          if (seen.has(key)) continue
          seen.add(key)
          const lines = text.split('\n').filter((l) => l.slice(l.indexOf(' ') + 1).includes(term))
          if (!lines.length) continue
          follow.push(...identifiers(lines.join('\n')), ...identifiers(text))
          blocks.push(
            repo.name + ' @ ' + repo.ref + ' · ' + hit.path + ' · ' + term + '\n' + text.slice(0, 1800),
          )
          if (blocks.length === 5) break
        }
        results.push(blocks)
      } catch {
        results.push([repo.name + ' · ' + term + ' · search unavailable'])
      }
    }
    groups.push(roundRobin(results))
  }
  signal?.throwIfAborted()
  const blocks = roundRobin(groups)
  const header = '### Search · ' + queries.join(' / ') + '\n'
  const sample = blocks.join('\n\n') || 'No usable matches'
  return {
    text: header + sample.slice(0, limit) + (sample.length > limit ? '\n[truncated]' : ''),
    follow: [...new Set(follow)].filter((s) => !queries.includes(s)).slice(0, 2),
  }
}

export type Coverage = {
  name: string
  total: number
  full: number
  partial: number
  truncated: string[]
  omitted: string[]
}
export type Draft = { scope: Scope; coverage: Coverage[]; deep: boolean }

export async function collect(
  rows: Row[],
  goal: string,
  term: string,
  cn: boolean,
  extras: Set<string>,
  graph?: Graph,
  pinned: Set<string> = new Set(),
  signal?: AbortSignal,
) {
  const scope = scopeFor(rows)
  const groups = rows
    .filter((r) => r.mode === 'Review')
    .sort((a, b) => a.repo.id.localeCompare(b.repo.id))
    .map((row) => {
      const files = row.files ?? []
      const stats: Coverage = {
        name: row.repo.name,
        total: files.length,
        full: 0,
        partial: 0,
        truncated: [],
        omitted: [],
      }
      const rank = (path: string) => (pinned.has(row.repo.id + path) ? -1 : priority(path))
      const queue = files
        .filter((f) => {
          if (!allowed(f.path) || (f.newFile && !extras.has(row.repo.id + f.path))) {
            stats.omitted.push('[filtered]')
            return false
          }
          return true
        })
        .sort((a, b) => rank(a.path) - rank(b.path) || a.path.localeCompare(b.path))
      return { row, stats, queue, rank, blocks: [] as string[] }
    })
  let remaining = 32000
  const hints: ReturnType<typeof clues>[] = []
  const paths: string[] = []
  // Reserve a share for all active repositories, then redistribute unused space each pass.
  while (remaining > 0) {
    const active = groups.filter((g) => g.queue.length)
    if (!active.length) break
    const reserved = Math.floor(remaining / active.length)
    const share = Math.min(9000, reserved)
    if (share < 200) break
    for (const { row, stats, queue, rank, blocks } of active) {
      signal?.throwIfAborted()
      const file = queue.shift()!.path
      try {
        const patch = clean(await window.mesh('patch', { ...range(row), file }))
        if (!patch.trim() || /^Binary files /m.test(patch)) throw Error()
        const peers = 1 + queue.filter((f) => rank(f.path) === rank(file)).length
        const allowance = Math.max(1200, Math.floor(reserved / peers))
        const part = patch.slice(0, Math.min(share, allowance))
        remaining -= part.length
        if (part.length < patch.length) {
          stats.partial++
          stats.truncated.push(file)
        } else stats.full++
        blocks.push(part + (part.length < patch.length ? '\n[truncated]' : ''))
        if (priority(file) < 3) {
          hints.push(clues(part))
          paths.push(file.split('/').pop()!.split('.')[0])
        }
      } catch {
        stats.omitted.push(file + ' [unavailable]')
      }
    }
  }
  if (remaining === 32000) throw Error(cn ? '没有可用的差异，请检查范围或文件大小。' : 'No readable changes.')
  const coverage = groups.map((g) => {
    g.stats.omitted.push(...g.queue.map((f) => f.path))
    return g.stats
  })
  const blocks = groups.map(({ row, stats, blocks }) =>
    [
      '## ' + stats.name + ' · ' + row.base + ' → ' + row.target,
      'Files: ' +
        stats.total +
        ' · Full: ' +
        stats.full +
        ' · Partial: ' +
        stats.partial +
        ' · Omitted: ' +
        stats.omitted.length,
      ...blocks,
    ].join('\n'),
  )
  const seeds = [
    term.trim(),
    ...roundRobin(hints.map((h) => h.routes)).slice(0, 3),
    ...roundRobin(hints.map((h) => h.names)),
    ...roundRobin(hints.map((h) => h.fields)),
    ...paths,
  ]
  const first = await trace(scope, seeds, 7500, signal)
  const next = first.follow.length ? await trace(scope, first.follow, 5000, signal) : undefined
  const links = graph?.edges.map((e) => [e.from.name, e.to.name, e.label, e.detail].join(' · ')).join('\n')
  const prompt = [
    cn
      ? '请用中文评审。列出行为变化、跨仓影响路径、触发条件、文件行号、验证建议和覆盖缺口。'
      : 'Review behavior changes, cross-repo impact paths, triggers, file and line evidence, checks and gaps.',
    goal,
    'Partial evidence only. Searches and dependencies are hints, not confirmed calls. No tests run. WORK searches use HEAD.',
    ...scope.map((r) => [r.name, r.context ? 'Context' : 'Review', r.ref || 'no commit'].join(' · ')),
    ...blocks,
    links &&
      ['Dependency hints', graph?.source, graph?.warnings?.join(', '), links.slice(0, 2500)].join('\n'),
    first.text,
    next && 'Related identifiers (second hop)\n' + next.text,
  ]
    .filter(Boolean)
    .join('\n\n')
  return { scope, coverage, prompt }
}
