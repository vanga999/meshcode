import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, writeFile, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { git, checkHash } from './git.ts'

export type Scan = { count: number; edges: [string, string][]; partial: boolean }
const run = promisify(execFile)
const maxBytes = 24 * 1024 * 1024
type Source = { name: string; hash: string; size: number }

// Read regular Git blobs directly. No checkout, filters, symlinks or project configuration.
async function snapshot(dir: string, ref: string) {
  const tree = await git(dir, 'ls-tree', '-rlz', checkHash(ref))
  const sources: Source[] = []
  let bytes = 0,
    partial = false
  for (const record of tree.split('\0')) {
    const match = record.match(/^100(?:644|755) blob ([0-9a-f]+) +(\d+)\t(.+)$/)
    if (!match) continue
    const [, hash, length, name] = match
    if (/secret|credential|private[-_]?key/i.test(name)) continue
    if (
      !/\.[cm]?[jt]sx?$/.test(name) ||
      /(^|\/)(?:\.|node_modules\/|dist\/|build\/|target\/|vendor\/|coverage\/)|\.min\.js$|\.d\.ts$/.test(
        name,
      ) ||
      name.includes('\\')
    )
      continue
    const size = Number(length)
    if (name.length > 900 || sources.length >= 2000 || size > 512 * 1024 || bytes + size > maxBytes) {
      partial = true
      continue
    }
    sources.push({ name, hash, size })
    bytes += size
  }
  return { sources, partial }
}
async function materialize(dir: string, cwd: string, sources: Source[]) {
  const batch = run('git', ['-c', 'core.fsmonitor=false', 'cat-file', '--batch'], {
    cwd: dir,
    encoding: 'buffer',
    timeout: 20000,
    maxBuffer: maxBytes + 1024 * 1024,
    env: { PATH: process.env.PATH, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '', GIT_TERMINAL_PROMPT: '0' },
  })
  batch.child.stdin!.on('error', () => {})
  batch.child.stdin!.end(sources.map((s) => s.hash + '\n').join(''))
  const { stdout } = await batch
  let offset = 0
  for (const { hash, name, size } of sources) {
    const header = hash + ' blob ' + size + '\n'
    if (stdout.toString('ascii', offset, offset + header.length) !== header) throw Error('Invalid Git blob')
    offset += header.length
    const file = join(cwd, name)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, stdout.subarray(offset, offset + size), { flag: 'wx', mode: 0o600 })
    offset += size + 1
  }
}
async function analyze(worker: string, dir: string, ref: string): Promise<Scan> {
  const { sources, partial } = await snapshot(dir, ref)
  if (!sources.length) return { count: 0, edges: [], partial }
  const cwd = await mkdtemp(join(await realpath(tmpdir()), 'meshcode-map-'))
  try {
    await materialize(dir, cwd, sources)
    const { stdout } = await run(
      process.execPath,
      [
        '--permission',
        '--allow-fs-read=' + worker,
        '--allow-fs-read=' + cwd,
        '--max-old-space-size=512',
        join(worker, 'worker.mjs'),
      ],
      {
        cwd,
        timeout: 45000,
        killSignal: 'SIGKILL',
        maxBuffer: 1024 * 1024,
        env: { ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ASAR: '1' },
      },
    )
    const { edges, count } = JSON.parse(stdout) as Scan
    const names = new Set(sources.map((s) => s.name))
    return {
      count: sources.length,
      edges: edges.filter(([a, b]) => names.has(a) && names.has(b)).slice(0, 100),
      partial: partial || edges.length > 100 || count < sources.length,
    }
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}
export function analyzer(worker: string) {
  const cache = new Map<string, Promise<Scan>>()
  let queue = Promise.resolve()
  return (dir: string, ref: string, refresh = false) => {
    const key = dir + '@' + checkHash(ref)
    const prev = cache.get(key)
    if (prev && !refresh) return prev
    const pending = queue.then(() => analyze(worker, dir, ref))
    queue = pending.then(
      () => {},
      () => {
        if (cache.get(key) === pending) cache.delete(key)
      },
    )
    if (cache.size >= 60) cache.delete(cache.keys().next().value!)
    cache.set(key, pending)
    return pending
  }
}
