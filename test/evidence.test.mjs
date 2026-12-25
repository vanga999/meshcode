import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compare, excerpts } from '../src/git.ts'
import { collect, trace, scopeFor } from '../src/ui/evidence.ts'
import { parsePlan } from '../src/agent.ts'

const row = (id, paths) => ({
  repo: { id, name: id },
  mode: 'Review',
  base: 'EMPTY',
  target: 'a'.repeat(40),
  files: paths.map((path) => ({ path })),
})
const review = (rows) => collect(rows, '', '', true, new Set())

test('file priority and fair allocation survive reversed repository order', async () => {
  const big = row('big', ['README.md', 'pnpm-lock.yaml', 'A.ts', 'B.ts', 'C.ts', 'D.ts', '.env', 'new.ts'])
  big.files.at(-1).newFile = true
  const small = row('small', ['Only.java'])
  const reads = []
  global.window = {
    mesh: async (op, q) => {
      if (op === 'excerpts') return []
      reads.push(q.file)
      return q.file === 'Only.java' ? '+ changedSmall()' : '+ ' + 'x'.repeat(12000)
    },
  }
  const a = await review([big, small])
  const b = await review([small, big])
  assert.equal(a.prompt, b.prompt)
  assert.deepEqual(reads.slice(0, 2), ['A.ts', 'Only.java'])
  assert.match(a.prompt, /changedSmall/)
  assert.deepEqual(a.coverage[0].truncated.slice(0, 4), ['A.ts', 'B.ts', 'C.ts', 'D.ts'])
  assert.equal(a.coverage[0].partial + a.coverage[0].omitted.length, 8)
  assert.ok(a.coverage[0].omitted.includes('pnpm-lock.yaml'))
  assert.equal(a.coverage[1].full, 1)
  assert.ok(!reads.includes('.env') && !reads.includes('new.ts'))
  reads.length = 0
  await collect([big], '', '', true, new Set(), undefined, new Set(['bigREADME.md', 'big.env']))
  assert.equal(reads[0], 'README.md')
  assert.ok(!reads.includes('.env'))
})

test('route → client wrapper → unchanged caller at pinned commits, respecting exclusion and redaction', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'mesh-evidence-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
  git('init', '-q')
  const commit = () => {
    git('add', '.')
    git(
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.org',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      'fixture',
    )
    return git('rev-parse', 'HEAD')
  }
  const api = (status) =>
    writeFile(
      join(dir, 'OrderController.ts'),
      'router.post("/orders/confirm", async () => {\n  return {status:"' + status + '"}\n})\n',
    )
  await api('OK')
  const base = commit()
  await api('CONFIRMED')
  const target = commit()
  await writeFile(join(dir, 'OrderApi.ts'), 'export const submit = () => http.post("/orders/confirm")')
  await writeFile(
    join(dir, 'Checkout.ts'),
    'const response = await submit()\nif (!response.ok) showRetry()\npassword = "hideMe"',
  )
  await writeFile(join(dir, '.env'), 'submit = hideMe')
  const client = commit()
  await writeFile(join(dir, 'Checkout.ts'), 'submit("dirty")')
  const server = { ...row('api', ['OrderController.ts']), base, target }
  const context = { ...row('client', []), mode: 'Context', target: client }
  const excluded = { ...row('omit', []), mode: 'Exclude' }
  const requests = []
  global.window = {
    mesh: async (op, q) => {
      requests.push(q)
      return op === 'patch' ? compare(dir, q) : excerpts(dir, q.ref, q.term)
    },
  }
  const result = await review([server, context, excluded])
  assert.match(result.prompt, /OrderApi.ts/)
  assert.match(result.prompt, /second hop[\s\S]*Checkout.ts[\s\S]*2 if .*showRetry/)
  assert.doesNotMatch(result.prompt, /hideMe|dirty|\.env/)
  assert.ok(requests.every((q) => q.id !== 'omit' && (q.id !== 'client' || q.ref === client)))
  const alone = await review([server, { ...context, mode: 'Exclude' }])
  assert.doesNotMatch(alone.prompt, /Checkout.ts|OrderApi.ts/)
  await assert.rejects(excerpts(dir, target, 'abc\nxyz'))
  assert.equal(git('status', '--porcelain'), 'M Checkout.ts')
})

test('agent accepts only bounded literal search plans and respects cancellation and WORK head', async () => {
  assert.deepEqual(parsePlan('{"search":["a.b","a.b","/api"]}'), ['a.b', '/api'])
  for (const s of [
    '{}',
    '{"search":["sh cmd"]}',
    '{"search":[],"exec":"run"}',
    '{"search":["aa","bb","cc","dd"]}',
  ])
    assert.throws(() => parsePlan(s))
  const scope = scopeFor([{ ...row('api', []), target: 'WORK', log: { head: 'b'.repeat(40) } }])
  assert.equal(scope[0].ref, 'b'.repeat(40))
  await assert.rejects(trace(scope, ['topic'], 500, AbortSignal.abort()))
})

test('Kafka topic links a publisher to a context listener and its handler', async () => {
  global.window = {
    mesh: async (op, q) => {
      if (op === 'patch') return '+ kafka.send("device.state", event);'
      if (q.id !== 'mcs') return []
      if (q.term === 'device.state')
        return [
          {
            path: 'Consumer.java',
            text: '12 @KafkaListener(topics="device.state")\n13 void onEvent(Event event) { freezeTasks(event); }',
          },
        ]
      if (q.term === 'freezeTasks')
        return [{ path: 'Tasks.java', text: '82 void freezeTasks(Event event) { pauseDispatch(); }' }]
      return []
    },
  }
  const result = await review([row('eap', ['Publisher.java']), { ...row('mcs', []), mode: 'Context' }])
  assert.match(result.prompt, /device\.state[\s\S]*Consumer.java[\s\S]*Tasks.java[\s\S]*pauseDispatch/)
})
