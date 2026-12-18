import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSkill, rawURL, localSkill } from '../src/skill-import.ts'
import { selection, instructions, removeSkill } from '../src/skills.ts'
import { modelEdges, cruiseEdges, dependencies, mapPrompt } from '../src/ui/dependencies.ts'
import { mkdtemp, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const text =
  '---\nname: test-skill\ndescription: >\n  check\n  code\nallowed-tools: Bash\n---\nCheck every branch.'
const skill = { ...parseSkill(text, 'Local'), id: 'sample' }
test('import snapshots metadata without granting tools or reading linked files', async () => {
  assert.equal(skill.description, 'check code\n'.trim())
  assert.match(skill.requirements, /disabled/)
  assert.throws(() => parseSkill(text.repeat(1000), 'Local'))
  assert.throws(() => parseSkill('---\nname: missing\n---\ncontent', 'Local'))
  const dir = await mkdtemp(join(tmpdir(), 'meshcode-test-'))
  try {
    await writeFile(join(dir, 'real'), text)
    assert.equal((await localSkill(join(dir, 'real'))).revision, skill.revision)
    await symlink('real', join(dir, 'SKILL.md'))
    await assert.rejects(localSkill(join(dir, 'SKILL.md')))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
test('GitHub public sources only', () => {
  assert.equal(
    rawURL('https://github.com/owner/repo/tree/main/skills/foo'),
    'https://raw.githubusercontent.com/owner/repo/main/skills/foo/SKILL.md',
  )
  assert.equal(
    rawURL('https://github.com/owner/repo/blob/dev/SKILL.md'),
    'https://raw.githubusercontent.com/owner/repo/dev/SKILL.md',
  )
  for (const url of [
    'http://github.com/a/b',
    'https://github.com.evil.test/a/b',
    'https://github.com/a/b/blob/main/script.sh',
    'https://github.com/a/b?token=x',
  ])
    assert.throws(() => rawURL(url))
})
test('inherit, override, combine, disable and remove without orphan bindings', () => {
  const lib = {
    items: [skill],
    scopes: { global: { review: ['sample'], map: ['sample'] }, project: { review: ['default', 'sample'] } },
  }
  assert.deepEqual(selection(lib, 'other', 'review'), ['sample'])
  assert.deepEqual(selection(lib, 'project', 'review'), ['default', 'sample'])
  const prompt = instructions(lib, 'project', ['review', 'security'])
  assert.match(prompt, /Meshcode/)
  assert.match(prompt, /test-skill @ /)
  assert.match(prompt, /Check every branch/)
  assert.doesNotMatch(prompt, /Security review/)
  assert.doesNotMatch(instructions(lib, 'project', ['review'], { review: ['default'] }), /test-skill/)
  assert.deepEqual(selection({ ...lib, items: [{ ...skill, disabled: true }] }, 'other', 'map'), ['default'])
  assert.equal(JSON.stringify(removeSkill(lib, 'sample')).includes('sample'), false)
})
const rows = ['client', 'secret', 'server'].map((name, i) => ({
  repo: { id: name, name, dir: '/private/' + name },
  log: { head: '123456789' },
  mode: i === 1 ? 'Exclude' : 'Review',
  target: 'WORK',
}))
test('manifest and AI adapters share the same included repositories, using HEAD', async () => {
  globalThis.window = {
    mesh: async (action, { id, ref }) => {
      assert.equal(action, 'manifests')
      assert.equal(ref, '123456789')
      assert.notEqual(id, 'secret')
      return [{ name: id, uses: ['server'], file: 'package.json' }]
    },
  }
  try {
    assert.equal((await dependencies(rows)).length, 1)
    const prompt = await mapPrompt(rows, skill)
    assert.doesNotMatch(prompt, /secret|private/)
    const edge = { from: 0, to: 1, label: 'server', detail: 'package.json' }
    assert.equal(modelEdges(JSON.stringify([edge]), rows)[0].to.name, 'server')
    for (const to of [0, 2, -1, '1']) assert.throws(() => modelEdges(JSON.stringify([{ ...edge, to }]), rows))
    assert.throws(() => modelEdges('no graph', rows))
  } finally {
    delete globalThis.window
  }
})
test('dependency-cruiser maps only resolved local modules', () => {
  const modules = [
    {
      source: 'a',
      dependencies: [{ resolved: 'b' }, { resolved: 'unknown' }, { resolved: 'b', couldNotResolve: true }],
    },
    { source: 'b', dependencies: [] },
  ]
  const edges = cruiseEdges(JSON.stringify({ modules }), 'repo')
  assert.equal(edges.length, 1)
  assert.equal(edges[0].detail, 'a → b')
  assert.throws(() => cruiseEdges('{}', 'repo'))
})
