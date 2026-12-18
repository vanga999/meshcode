import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, symlink, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { analyzer } from '../src/analyzer.ts'
import { automaticGraph } from '../src/ui/dependencies.ts'

test('bundled analyzer uses selected commit, ignores worktree, scripts and symlinks, caches and refreshes', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'meshcode-graph-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'main')
  function commit() {
    git('add', '.')
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'change')
    return git('rev-parse', 'HEAD')
  }
  await writeFile(join(dir, 'entry.ts'), 'import {v} from "./value"; console.log(v)')
  await writeFile(join(dir, 'value.ts'), 'export const v:number=1')
  await writeFile(join(dir, '.dependency-cruiser.cjs'), 'throw new Error("must not run")')
  await symlink('value.ts', join(dir, 'link.ts'))
  const first = commit()
  await writeFile(join(dir, 'entry.ts'), 'export const x=1')
  const next = commit()
  await writeFile(join(dir, 'entry.ts'), 'import "./value"')
  const before = git('status', '--porcelain')
  const scan = analyzer(resolve('dist/main/analyzer'))
  const cached = scan(dir, first)
  assert.equal(cached, scan(dir, first))
  assert.deepEqual(await cached, { count: 2, edges: [['entry.ts', 'value.ts']], partial: false })
  assert.deepEqual((await scan(dir, next)).edges, [])
  const forced = scan(dir, first, true)
  assert.notEqual(forced, cached)
  assert.deepEqual(await forced, await cached)
  assert.equal(git('status', '--porcelain'), before)
  assert.throws(() => scan(dir, 'HEAD'))
})
test('mixed graphs include Maven, Go and JS, skip excluded repos and degrade on tool failure', async (t) => {
  const rows = ['a', 'b', 'c'].map((id) => ({
    repo: { id, name: id },
    log: { head: '12345678' },
    target: 'WORK',
    mode: id === 'c' ? 'Exclude' : 'Review',
  }))
  t.after(() => {
    delete globalThis.window
  })
  const actions = []
  globalThis.window = {
    mesh: async (k, { id, ref }) => {
      actions.push([k, id, ref])
      if (k === 'imports') {
        if (id === 'b') throw Error('unavailable')
        return { count: 2, partial: false, edges: [['a.ts', 'b.ts']] }
      }
      return [
        { file: 'pom.xml', name: 'maven:' + id, uses: ['maven:b'] },
        { file: 'go.mod', name: 'go:' + id, uses: ['go:b'] },
      ]
    },
  }
  const result = await automaticGraph(rows, 'default')
  assert.deepEqual(
    result.edges.map((e) => e.label),
    ['maven:b', 'a · import', 'go:b'],
  )
  assert.deepEqual(result.warnings, ['b · dependency-cruiser error'])
  assert.ok(actions.every(([, id, ref]) => id !== 'c' && ref === '12345678'))
  actions.length = 0
  await automaticGraph(rows, 'manifest')
  assert.ok(actions.every(([k]) => k === 'manifests'))
})
