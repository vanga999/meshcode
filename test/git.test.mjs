import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, writeFile, readFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compare, history, root, search } from '../src/git.ts'
import { validate } from '../src/reviewer.ts'
import { allowed, clean, lanes } from '../src/ui/workspace.ts'

test('view root commits, Chinese paths, tags, staged and untracked changes without changing Git state', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'meshcode-test-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd: folder, encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'main')
  const dir = await root(folder)
  const save = (name, text) => writeFile(join(dir, name), text)
  await save('示 例.ts', 'function confirmOrder(){}\n')
  assert.equal((await history(dir)).head, '')
  assert.equal((await compare(dir, { base: 'EMPTY', target: 'WORK' }))[0].newFile, true)
  git('add', '.')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'root')
  git('tag', 'v1')
  const log = await history(dir, 'refs/tags/v1')
  assert.equal(log.commits.length, 1)
  assert.equal(lanes(log)[0].lane, 0)
  const base = log.head
  assert.equal((await compare(dir, { base: 'EMPTY', target: base }))[0].path, '示 例.ts')
  assert.match(await search(dir, base, 'confirmOrder'), /confirmOrder/)
  await save('示 例.ts', 'one\n')
  git('add', '.')
  await save('示 例.ts', 'two\n')
  await save('new file', 'content\n')
  await symlink('new file', join(dir, 'link'))
  const before = git('status', '--porcelain'),
    index = await readFile(join(dir, '.git/index'))
  const range = { base, target: 'WORK' }
  const files = await compare(dir, range)
  assert.ok(files.some((f) => f.staged && f.unstaged))
  assert.match(await compare(dir, { ...range, file: 'new file' }), /content/)
  await assert.rejects(compare(dir, { ...range, file: 'link' }))
  await assert.rejects(compare(dir, { ...range, file: '../outside' }))
  await assert.rejects(compare(dir, { ...range, base: '--help' }))
  assert.deepEqual(await readFile(join(dir, '.git/index')), index)
  assert.equal(git('status', '--porcelain'), before)
  assert.equal(git('rev-parse', 'HEAD'), base)
})
test('exclusions and credential handling', () => {
  assert.equal(allowed('src/.env.local'), false)
  assert.equal(allowed('private-key.pem'), false)
  assert.ok(!clean('password=abc').includes('abc'))
  assert.throws(() => validate({ kind: 'API', address: 'http://example.org', model: 'a' }))
  assert.doesNotThrow(() => validate({ kind: 'API', address: 'http://localhost:1234/v1', model: 'a' }))
})

test('recognize npm, Maven and Go manifest declarations', async () => {
  const { parseManifest } = await import('../src/git.ts')
  const a = parseManifest('package.json', '{"name":"web","dependencies":{"client":"^1"}}')
  assert.deepEqual(a.uses, ['npm:client'])
  const b = parseManifest(
    'pom.xml',
    '<project><parent><groupId>corp</groupId><artifactId>base</artifactId></parent><artifactId>svc</artifactId><dependencies><dependency><groupId>corp</groupId><artifactId>dto</artifactId></dependency></dependencies></project>',
  )
  assert.equal(b.name, 'maven:corp:svc')
  assert.deepEqual(b.uses, ['maven:corp:dto'])
  assert.deepEqual(parseManifest('go.mod', 'module git.test/app\nrequire git.test/api v1.0.2').uses, [
    'go:git.test/api',
  ])
})

test('CLI adapters pass read-only options and provide prompts through stdin in an isolated directory', async (t) => {
  const { run } = await import('../src/reviewer.ts')
  const folder = await mkdtemp(join(tmpdir(), 'meshcode-cli-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const address = join(folder, 'agent')
  await writeFile(address, '#!/bin/sh\npwd\nprintf "%s\\n" "$@"\ncat\n', { mode: 0o700 })
  for (const kind of ['Codex', 'Claude Code']) {
    const answer = await run(
      { address, kind, model: 'test' },
      '',
      'sample review',
      new AbortController().signal,
    )
    assert.ok(!answer.includes(process.cwd()))
    assert.match(answer, kind === 'Codex' ? /--sandbox\nread-only/ : /--tools\n\n--permission-mode\ndontAsk/)
    assert.ok(answer.endsWith('sample review'))
  }
})
