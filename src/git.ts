import type { Change, History } from './shared.ts'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { realpath, lstat } from 'node:fs/promises'
import path from 'node:path'
const run = promisify(execFile)
export async function git(cwd: string, ...args: string[]) {
  try {
    return (
      await run(
        'git',
        [
          '--no-pager',
          '--literal-pathspecs',
          '-c',
          'core.fsmonitor=false',
          '-c',
          'core.hooksPath=/dev/null',
          ...args,
        ],
        {
          cwd,
          timeout: 15000,
          maxBuffer: 12 * 1024 * 1024,
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            LC_ALL: 'C',
            GIT_OPTIONAL_LOCKS: '0',
            GIT_NO_LAZY_FETCH: '1',
            GIT_ALLOW_PROTOCOL: '',
            GIT_TERMINAL_PROMPT: '0',
          },
        },
      )
    ).stdout
  } catch (error) {
    const e = error as { code: number; stdout: string; stderr: string; message: string }
    if (args.includes('--no-index') && e.code === 1 && e.stdout.startsWith('diff --git ')) return e.stdout
    if (args.includes('grep') && e.code === 1) return ''
    throw Error(e.stderr?.trim() || e.message)
  }
}
export async function root(dir: string) {
  const cwd = await realpath(dir)
  if ((await git(cwd, 'rev-parse', '--show-toplevel')).trimEnd() !== cwd)
    throw Error('请输入非裸 Git 仓库的根目录')
  return cwd
}
export const checkHash = (id: string) => {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(id)) throw Error('无效的提交 ID')
  return id
}
export async function history(dir: string, branch = 'HEAD', limit = 100): Promise<History> {
  const branches = (
    await git(dir, 'for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes', 'refs/tags')
  )
    .trim()
    .split('\n')
    .filter(Boolean)
  if (branch !== 'HEAD' && !branches.includes(branch)) throw Error('分支不存在')
  const head = (await git(dir, 'rev-parse', '--verify', 'HEAD').catch(() => '')).trim()
  const current = await git(dir, 'branch', '--show-current')
  if (!head && branch === 'HEAD') return { head, current: current.trim(), branches, commits: [] }
  const raw = await git(
    dir,
    'log',
    '--topo-order',
    '-n',
    String(Math.min(2000, Math.max(1, Number(limit) || 100))),
    '--format=%H%x00%P%x00%an%x00%aI%x00%s%x00%d%x00',
    branch,
    '--',
  )
  const parts = raw.trim().split('\0'),
    commits = []
  for (let i = 0; i + 5 < parts.length; i += 6) {
    const [id, parents, author, date, title, refs] = parts.slice(i, i + 6)
    commits.push({
      id: id.trim(),
      parents: parents.split(' ').filter(Boolean),
      author,
      date,
      title,
      refs: refs.trim(),
    })
  }
  return { head, current: current.trim() || head.slice(0, 8), branches, commits }
}
export async function compare(
  dir: string,
  { base, target, file }: { base: string; target: string; file?: string },
) {
  const work = target === 'WORK'
  const empty = base === 'EMPTY'
  const start = empty ? (await git(dir, 'hash-object', '-t', 'tree', '/dev/null')).trim() : checkHash(base)
  const ids = ['diff', start, ...(work ? [] : [checkHash(target)])]
  const opts = ['--no-ext-diff', '--no-textconv', '--no-color', '--no-renames']
  if (
    file !== undefined &&
    (!file || file.includes('\0') || file.split('/').some((part) => ['', '.', '..', '.git'].includes(part)))
  )
    throw Error('Invalid file path')
  const paths = file === undefined ? [] : [file]
  const raw = await git(dir, ...ids, ...opts, '--numstat', '-z', '--', ...paths)
  const files: Change[] = raw
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const [add, del, ...name] = line.split('\t')
      return { add, del, path: name.join('\t') }
    })
  if (work) {
    const [staged, unstaged] = await Promise.all([
      git(dir, 'diff', ...opts, '--cached', '--name-only', '-z', '--', ...paths),
      git(dir, 'diff', ...opts, '--name-only', '-z', '--', ...paths),
    ])
    const index = new Set(staged.split('\0').filter(Boolean)),
      dirty = new Set(unstaged.split('\0').filter(Boolean))
    for (const f of files) {
      f.staged = index.has(f.path)
      f.unstaged = dirty.has(f.path)
    }
    const tracked = new Set(files.map((f) => f.path))
    for (const name of index)
      if (!tracked.has(name))
        files.push({ path: name, add: '0', del: '0', staged: true, unstaged: dirty.has(name) })
    const untracked = await git(dir, 'ls-files', '--others', '--exclude-standard', '-z', '--', ...paths)
    for (const name of untracked.split('\0').filter(Boolean)) {
      if (!tracked.has(name) && !index.has(name))
        files.push({ path: name, newFile: true, add: '?', del: '0' })
    }
  }
  if (file === undefined) return files
  const match = files.find((f) => f.path === file)
  if (!match) throw Error('文件已变化，请刷新')
  if (match.newFile) {
    const stat = await lstat(path.join(dir, file))
    if (
      (await realpath(path.join(dir, file))) !== path.join(dir, file) ||
      !stat.isFile() ||
      stat.size > 1024 * 1024
    )
      throw Error('暂不预览链接、目录或超过 1 MB 的新文件')
  }
  const diff = await git(
    dir,
    ...(match.newFile ? ['diff', '--no-index'] : ids),
    ...opts,
    '-U4',
    '--',
    ...(match.newFile ? ['/dev/null'] : []),
    file,
  )
  if (diff.length > 500000) throw Error('单文件差异超过 50 万字符，请缩小比较范围')
  if (work && match.staged && match.unstaged && !diff) {
    return (
      (await git(dir, 'diff', ...opts, '--cached', '--', file)) +
      '\n--- Unstaged ---\n' +
      (await git(dir, 'diff', ...opts, '--', file))
    )
  }
  return diff
}

export async function search(dir: string, ref: string, term: string) {
  const raw = await git(
    dir,
    'grep',
    '--no-textconv',
    '-I',
    '-n',
    '-F',
    '-m',
    '4',
    '-e',
    term,
    checkHash(ref),
    '--',
  )
  return raw
    .split('\n')
    .filter(Boolean)
    .slice(0, 60)
    .map((l) => l.slice(ref.length + 1, ref.length + 362))
    .join('\n')
}

export type Manifest = { file: string; name: string; uses: string[] }
export function parseManifest(file: string, s: string): Manifest | undefined {
  if (file.endsWith('package.json')) {
    try {
      const p = JSON.parse(s)
      return {
        file,
        name: typeof p.name === 'string' ? 'npm:' + p.name : '',
        uses: Object.keys({
          ...p.dependencies,
          ...p.devDependencies,
          ...p.peerDependencies,
          ...p.optionalDependencies,
        }).map((k) => 'npm:' + k),
      }
    } catch {
      return
    }
  }
  if (file.endsWith('pom.xml')) {
    const xml = s.replace(/<!--[\s\S]*?-->/g, '')
    const key = (block: string, group = '') => {
      const g = block.match(/<groupId>\s*([^<\s]+)/)?.[1] || group
      const a = block.match(/<artifactId>\s*([^<\s]+)/)?.[1]
      return g && a && !g.includes('$') && !a.includes('$') ? 'maven:' + g + ':' + a : ''
    }
    const parent = xml.match(/<parent>[\s\S]*?<\/parent>/)?.[0] || ''
    const project = xml
      .replace(parent, '')
      .split(/<dependencies>|<dependencyManagement>|<build>|<profiles>/)[0]
    return {
      file,
      name: key(project, parent.match(/<groupId>\s*([^<\s]+)/)?.[1]),
      uses: [...xml.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)].map((m) => key(m[1])).filter(Boolean),
    }
  }
  if (file.endsWith('go.mod')) {
    const name = s.match(/^module\s+(\S+)/m)?.[1]
    if (!name) return
    return {
      file,
      name: 'go:' + name,
      uses: [...s.matchAll(/^\s*(?:require\s+)?(\S+)\s+v\d/gm)].map((m) => 'go:' + m[1]),
    }
  }
}
const manifestCache = new Map<string, Manifest[]>()
export async function manifests(dir: string, ref: string, refresh = false) {
  checkHash(ref)
  const key = dir + '@' + ref
  if (!refresh && manifestCache.has(key)) return manifestCache.get(key)!
  const files = (await git(dir, 'ls-tree', '-r', '-z', '--name-only', ref))
    .split('\0')
    .filter(
      (f) =>
        /(^|\/)(package\.json|pom\.xml|go\.mod)$/.test(f) &&
        !/(^|\/)(node_modules|vendor|dist|target)\//.test(f),
    )
    .slice(0, 60)
  const results: Manifest[] = []
  for (const file of files) {
    const text = await git(dir, 'cat-file', 'blob', ref + ':' + file).catch(() => '')
    const parsed = parseManifest(file, text)
    if (parsed) results.push(parsed)
  }
  if (manifestCache.size >= 60) manifestCache.delete(manifestCache.keys().next().value!)
  manifestCache.set(key, results)
  return results
}

// NUL separators keep paths containing colons unambiguous. Never follow a working-tree path.
export async function excerpts(dir: string, ref: string, term: string) {
  if (term.length < 2 || term.length > 120 || /[\x00-\x1f]/.test(term)) throw Error('Invalid search')
  const raw = await git(
    dir,
    'grep',
    '--no-textconv',
    '-I',
    '-z',
    '-n',
    '-F',
    '-m',
    '2',
    '-C',
    '5',
    '-e',
    term,
    checkHash(ref),
    '--',
  )
  const files = new Map<string, string[]>()
  for (const line of raw.split('\n')) {
    const [name, num, text] = line.split('\0')
    if (!name.startsWith(ref + ':') || !/^\d+$/.test(num) || text === undefined) continue
    const path = name.slice(ref.length + 1)
    const lines = files.get(path) ?? []
    lines.push(num + ' ' + text.slice(0, 360))
    files.set(path, lines)
    if (files.size > 100) break
  }
  return [...files].map(([path, lines]) => ({ path, text: lines.join('\n') }))
}
