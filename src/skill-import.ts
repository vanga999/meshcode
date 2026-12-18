import { open } from 'node:fs/promises'
import { constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { parse } from 'yaml'
import { z } from 'zod'

const limit = 65536
const metadata = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[\p{L}\p{N}_. -]+$/u),
  description: z.string().trim().min(1).max(1500),
  compatibility: z.string().max(1000).optional(),
  'allowed-tools': z.unknown().optional(),
})
export function parseSkill(text: string, source: string) {
  if (Buffer.byteLength(text) > limit) throw Error('SKILL.md exceeds 64 KiB')
  const match = text
    .replace(/^\uFEFF/, '')
    .replaceAll('\r\n', '\n')
    .match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*\n([\s\S]+)$/)
  if (!match || !match[2].trim()) throw Error('Expected YAML front matter and instructions in SKILL.md')
  const meta = metadata.parse(parse(match[1], { maxAliasCount: 0, schema: 'core' }))
  return {
    name: meta.name,
    description: meta.description,
    body: match[2].trim(),
    source,
    revision: createHash('sha256').update(text).digest('hex').slice(0, 12),
    requirements: [meta.compatibility, meta['allowed-tools'] ? 'allowed-tools (disabled)' : '']
      .filter(Boolean)
      .join(' · '),
  }
}
export async function localSkill(path: string) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > limit) throw Error('Choose a regular SKILL.md up to 64 KiB')
    const buf = Buffer.alloc(limit + 1)
    const { bytesRead } = await file.read(buf)
    if (bytesRead > limit || bytesRead !== stat.size) throw Error('Read failed. Try again.')
    return parseSkill(buf.toString('utf8', 0, bytesRead), 'Local')
  } finally {
    await file.close()
  }
}
export function rawURL(source: string) {
  const url = new URL(source)
  const parts = url.pathname.split('/').slice(1)
  if (parts.at(-1) === '') parts.pop()
  if (
    url.protocol !== 'https:' ||
    url.host !== 'github.com' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    parts.length < 2 ||
    parts.some((x) => !/^[-\w.]+$/.test(x))
  )
    throw Error('Expected https://github.com/owner/repo/tree/ref/folder')
  const [owner, repo, kind, ref, ...path] = parts
  if (parts.length !== 2 && (!['tree', 'blob'].includes(kind) || !ref))
    throw Error('Use a GitHub repository, tree or SKILL.md URL')
  if (kind === 'blob' && path.pop() !== 'SKILL.md') throw Error('Select SKILL.md')
  return ['https://raw.githubusercontent.com', owner, repo, ref || 'HEAD', ...path, 'SKILL.md'].join('/')
}
export async function githubSkill(source: string) {
  const res = await fetch(rawURL(source), { redirect: 'error', signal: AbortSignal.timeout(15000) })
  if (!res.ok || !res.body) throw Error('GitHub SKILL.md: ' + res.status)
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of res.body) {
    size += chunk.length
    if (size > limit) throw Error('SKILL.md exceeds 64 KiB')
    chunks.push(Buffer.from(chunk))
  }
  return parseSkill(Buffer.concat(chunks).toString('utf8'), source)
}
