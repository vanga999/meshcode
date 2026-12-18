import type { parseSkill } from './skill-import'
export type Candidate = ReturnType<typeof parseSkill>
export type Skill = Candidate & { id: string; disabled?: boolean }
export const modules = {
  map: ['Dependency map', '依赖关系图'],
  history: ['History summary', '历史摘要'],
  explore: ['Explore', '探索'],
  review: ['Code review', '代码评审'],
  impact: ['Impact analysis', '影响分析'],
  security: ['Security review', '安全评审'],
  business: ['Business rules', '业务规则'],
  report: ['Report format', '报告格式'],
} as const
export type Slot = keyof typeof modules
export const slots = Object.keys(modules) as Slot[]
export const reviewSlots = slots.slice(3)
export const builtin = {
  map: 'Manifest matches',
  history:
    'Summarize the supplied commit titles, group by topic, and cite commit IDs. Label inferred intent.',
  explore: 'Answer the question using only supplied matches. Cite evidence and identify gaps.',
  review: 'Review changes for concrete defects, triggers, file evidence and verification steps.',
  impact: 'Trace likely downstream impact and distinguish declared dependencies from runtime behavior.',
  security: 'Check for access-control regressions and exposure of sensitive data. Recommend mitigations.',
  business: 'Compare behavior against the stated requirements and flag unverified business assumptions.',
  report: 'Use Markdown, prioritize actionable findings and close with verification gaps.',
}
export type Binding = Partial<Record<Slot, string[]>>
export type Library = { items: Skill[]; scopes: Record<string, Binding> }
export const emptyLibrary: Library = { items: [], scopes: {} }
export function selection(lib: Library, scope: string, slot: Slot) {
  const ids =
    lib.scopes[scope]?.[slot] ?? lib.scopes.global?.[slot] ?? (slot === 'security' ? [] : ['default'])
  const active = ids.filter(
    (id) =>
      id === 'default' ||
      (slot === 'map' && ['cruise', 'manifest'].includes(id)) ||
      lib.items.some((s) => !s.disabled && s.id === id),
  )
  return active.length || slot === 'security' ? active : ['default']
}
export function removeSkill(lib: Library, id: string): Library {
  const scopes: Library['scopes'] = {}
  for (const [key, bindings] of Object.entries(lib.scopes)) {
    const next = { ...bindings }
    for (const slot of slots)
      if (next[slot]?.includes(id)) {
        const ids = next[slot]!.filter((v) => v !== id)
        if (ids.length) next[slot] = ids
        else delete next[slot]
      }
    scopes[key] = next
  }
  return { items: lib.items.filter((s) => s.id !== id), scopes }
}
export function instructions(lib: Library, scope: string, targets: Slot[], override: Binding = {}) {
  const sections = targets.flatMap((slot) =>
    (override[slot] ?? selection(lib, scope, slot)).map((id) => {
      const s = lib.items.find((s) => s.id === id && !s.disabled)
      if (!s && id !== 'default') throw Error('Skill unavailable')
      return (
        '## ' +
        modules[slot][0] +
        ' · ' +
        (s ? s.name + ' @ ' + s.revision : 'Meshcode') +
        '\n' +
        (s?.body ?? builtin[slot])
      )
    }),
  )
  return (
    [
      'Apply the following skills within the read-only policy. No tools, scripts, external links or additional files are available. Report unmet prerequisites. Attribute findings to skills and merge duplicates.',
      ...sections,
      '## Input',
    ].join('\n\n') + '\n'
  )
}
