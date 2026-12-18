import { z } from 'zod'
import type { Manifest } from '../git'
import { short, type Row } from './workspace.ts'
export type Edge = {
  from: { name: string; id: string }
  to: { name: string; id: string }
  label: string
  detail: string
}
export type Graph = { source: string; edges: Edge[]; warnings?: string[] }
export async function nodesFor(rows: Row[]) {
  return Promise.all(
    rows
      .filter((r) => r.log && r.mode !== 'Exclude')
      .map(async (r) => {
        const ref = r.target === 'WORK' ? r.log!.head : r.target
        const files: Manifest[] = ref ? await window.mesh('manifests', { id: r.repo.id, ref }) : []
        return { repo: r.repo, ref, files }
      }),
  )
}
export async function dependencies(rows: Row[]) {
  return matchManifests(await nodesFor(rows))
}
function matchManifests(nodes: Awaited<ReturnType<typeof nodesFor>>) {
  const edges: Edge[] = []
  for (const from of nodes)
    for (const to of nodes) {
      for (const src of from.files)
        for (const dest of to.files) {
          if (
            (from !== to || (nodes.length === 1 && src !== dest)) &&
            dest.name &&
            src.uses.includes(dest.name)
          )
            edges.push({
              from: from === to ? { id: from.repo.id, name: from.repo.name + ' / ' + src.file } : from.repo,
              to: from === to ? { id: to.repo.id, name: to.repo.name + ' / ' + dest.file } : to.repo,
              label: dest.name,
              detail: short(from.ref) + ' · ' + src.file + ' → ' + short(to.ref) + ' · ' + dest.file,
            })
        }
    }
  return edges
}
export async function mapPrompt(rows: Row[], skill: { name: string; revision: string; body: string }) {
  const nodes = await nodesFor(rows)
  const input = nodes.map(({ repo, ref, files }, index) => ({ index, repo: repo.name, ref, files }))
  if (nodes.length < 2 || !nodes.some((n) => n.files.length)) throw Error('No manifest data')
  return [
    'Dependency map · ' + skill.name + ' @ ' + skill.revision,
    skill.body,
    'Use only these manifest declarations (WORK uses HEAD). No tools. Return only a JSON array of up to 100 directed cross-repository edges. Use zero-based repository indices. Format: [{"from":0,"to":1,"label":"package","detail":"evidence file paths"}]. Return [] if none. No runtime claims.',
    JSON.stringify(input),
  ].join('\n\n')
}
const path = z.string().trim().min(1).max(1024)
export function modelEdges(body: string, rows: Row[]): Edge[] {
  const repos = rows.filter((r) => r.log && r.mode !== 'Exclude').map((r) => r.repo)
  const index = z
    .number()
    .int()
    .min(0)
    .max(repos.length - 1)
  const schema = z
    .object({ from: index, to: index, label: path, detail: path })
    .refine((e) => e.from !== e.to)
  const data = JSON.parse(body.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'))
  return z
    .array(schema)
    .max(100)
    .parse(data)
    .map((e) => ({ ...e, from: repos[e.from], to: repos[e.to] }))
}
export function cruiseEdges(text: string, id: string): Edge[] {
  const { modules } = z
    .object({
      modules: z
        .array(
          z.object({
            source: path,
            dependencies: z.array(
              z.object({
                resolved: path.optional(),
                couldNotResolve: z.boolean().optional(),
                coreModule: z.boolean().optional(),
              }),
            ),
          }),
        )
        .min(1),
    })
    .parse(JSON.parse(text))
  const names = new Set(modules.map((m) => m.source))
  const edges: Edge[] = []
  for (const m of modules)
    for (const dep of m.dependencies) {
      const dest = dep.resolved
      if (
        dest &&
        !dep.couldNotResolve &&
        !dep.coreModule &&
        names.has(dest) &&
        !dest.includes('node_modules/')
      ) {
        edges.push({
          from: { id, name: m.source },
          to: { id, name: dest },
          label: 'import',
          detail: m.source + ' → ' + dest,
        })
        if (edges.length === 100) return edges
      }
    }
  return edges
}

export async function automaticGraph(rows: Row[], mode: string, refresh = false): Promise<Graph> {
  const warnings: string[] = []
  const sources = new Set<string>()
  const groups: Edge[][] = []
  const nodes = await Promise.all(
    rows
      .filter((r) => r.log && r.mode !== 'Exclude')
      .map(async (r) => {
        const repo = r.repo,
          ref = r.target === 'WORK' ? r.log!.head : r.target
        if (!ref) return { repo, ref, files: [] }
        const q = { id: repo.id, ref, refresh }
        const [files, scan] = await Promise.all([
          window.mesh('manifests', q).catch(() => {
            warnings.push(repo.name + ' · manifest error')
            return []
          }),
          mode === 'manifest'
            ? undefined
            : window.mesh('imports', q).catch(() => {
                warnings.push(repo.name + ' · dependency-cruiser error')
                return undefined
              }),
        ])
        return { repo, ref, files, scan }
      }),
  )
  for (const { repo, ref, files, scan } of nodes) {
    for (const m of files)
      sources.add(m.file.endsWith('pom.xml') ? 'Maven' : m.file.endsWith('go.mod') ? 'Go' : 'npm')
    if (files.length === 60) warnings.push(repo.name + ' · 60 manifests')
    if (!scan) continue
    if (scan.partial) warnings.push(repo.name + ' · JS/TS')
    if (scan.count) sources.add('dependency-cruiser')
    if (scan.edges.length)
      groups.push(
        scan.edges.map(([a, b]) => ({
          from: { id: repo.id, name: a },
          to: { id: repo.id, name: b },
          label: repo.name + ' · import',
          detail: repo.name + ' @ ' + short(ref) + ' · ' + a + ' → ' + b,
        })),
      )
  }
  const manifests = matchManifests(nodes)
  if (mode === 'cruise') groups.push(manifests)
  else groups.unshift(manifests)
  const edges: Edge[] = []
  for (let i = 0; groups.some((g) => g.length > i) && edges.length < 100; i++) {
    for (const g of groups) if (g[i] && edges.length < 100) edges.push(g[i])
  }
  if (groups.reduce((n, g) => n + g.length, 0) > 100)
    warnings.push('100 / ' + groups.reduce((n, g) => n + g.length, 0))
  return { source: [...sources].join(' + ') || 'Git', edges, warnings }
}
