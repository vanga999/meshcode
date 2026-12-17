import { useEffect, useState } from 'react'
import { ArrowRight, FolderGit2 } from 'lucide-react'
import type { Manifest } from '../git'
import type { Row } from './workspace'
import { short } from './workspace'
import { useText } from './language'

export async function dependencies(rows: Row[]) {
  const nodes = await Promise.all(
    rows
      .filter((r) => r.log && r.mode !== 'Exclude')
      .map(async (r) => {
        const ref = r.target === 'WORK' ? r.log!.head : r.target
        const files: Manifest[] = ref ? await window.mesh('manifests', { id: r.repo.id, ref }) : []
        return { repo: r.repo, ref, files }
      }),
  )
  const edges = []
  for (const from of nodes)
    for (const to of nodes) {
      if (from === to) continue
      for (const src of from.files)
        for (const dest of to.files) {
          if (dest.name && src.uses.includes(dest.name))
            edges.push({
              from: from.repo,
              to: to.repo,
              label: dest.name,
              detail: short(from.ref) + ' · ' + src.file + ' → ' + short(to.ref) + ' · ' + dest.file,
            })
        }
    }
  return edges
}
export function MapPanel({ rows, open }: { rows: Row[]; open: (id: string) => void }) {
  const t = useText()
  const [result, set] = useState<Awaited<ReturnType<typeof dependencies>>>([]),
    [versions, toggle] = useState(false),
    [failed, fail] = useState(false)
  const key = JSON.stringify(rows.map((r) => [r.repo.id, r.target, r.mode]))
  useEffect(() => {
    let current = true
    set([])
    fail(false)
    if (rows.length > 1)
      dependencies(rows).then(
        (edges) => {
          if (current) set(edges)
        },
        () => {
          if (current) fail(true)
        },
      )
    return () => {
      current = false
    }
  }, [key])
  const show = result.length > 0 && !versions
  return (
    <div className="panel">
      <div className="bar">
        <h2>{show ? t('Dependency map', '依赖关系图') : t('Revision map', '版本关系图')}</h2>
        <div className="grow" />
        <small>
          {show
            ? t('Manifest matches · Hover for evidence', '清单匹配 · 悬停查看证据')
            : failed
              ? t('Manifest scan incomplete', '清单扫描未完成')
              : t('Base → repository → target', '基线 → 仓库 → 目标')}
        </small>
        {!!result.length && (
          <button className="outline" onClick={() => toggle(!versions)}>
            {show ? t('Revisions', '版本') : t('Dependencies', '依赖')}
          </button>
        )}
      </div>
      <div className="map">
        {show
          ? result.slice(0, 100).map((e, i) => (
              <div className="track" key={i} title={e.detail}>
                <button className="outline" onClick={() => open(e.from.id)}>
                  <div className="tile">
                    <FolderGit2 />
                  </div>
                  <b className="ell">{e.from.name}</b>
                </button>
                <div className="wire" />
                <code className="ell" style={{ maxWidth: '35%' }}>
                  {e.label}
                </code>
                <ArrowRight />
                <button className="outline" onClick={() => open(e.to.id)}>
                  <div className="tile t2">
                    <FolderGit2 />
                  </div>
                  <b className="ell">{e.to.name}</b>
                </button>
              </div>
            ))
          : rows.map((r, i) => (
              <div className="track" key={r.repo.id}>
                <code>{short(r.base)}</code>
                <div className="wire" />
                <button className="outline" title={r.repo.dir} onClick={() => open(r.repo.id)}>
                  <div className={'tile t' + (i % 5)}>
                    <FolderGit2 />
                  </div>
                  <b className="ell">{r.repo.name}</b>
                </button>
                <div className="wire" />
                <code>{short(r.target)}</code>
              </div>
            ))}
      </div>
    </div>
  )
}
