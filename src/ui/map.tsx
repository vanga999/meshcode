import { useEffect, useState, useRef } from 'react'
import { ArrowRight, FolderGit2, RefreshCw } from 'lucide-react'
import { mapPrompt, cruiseEdges, type Graph } from './dependencies'
import type { Skill } from '../skills'
import { errorText } from './language'
import type { Row } from './workspace'
import { short } from './workspace'
import { useText } from './language'

export function MapPanel({
  rows,
  open,
  graph,
  skill,
  scanning,
  refresh,
  manual,
  preview,
  apply,
}: {
  graph?: Graph
  skill?: Skill
  scanning: boolean
  refresh: () => void
  manual: boolean
  preview: (s: string) => void
  apply: (g: Graph) => void
  rows: Row[]
  open: (id: string) => void
}) {
  const t = useText()
  const mounted = useRef(false)
  const [busy, wait] = useState(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [error, msg] = useState(''),
    [versions, toggle] = useState(false)
  const result = graph?.edges ?? []
  const included = rows.filter((r) => r.log && r.mode !== 'Exclude')
  const show = result.length > 0 && !versions
  return (
    <div className="panel">
      <div className="bar skillMapBar">
        <h2>{show ? t('Dependency map', '依赖关系图') : t('Revision map', '版本关系图')}</h2>
        <div className="grow" />
        {skill && (
          <button
            className="outline"
            disabled={busy || scanning || included.length < 2}
            onClick={async () => {
              try {
                msg('')
                wait(true)
                const prompt = await mapPrompt(rows, skill)
                if (mounted.current) {
                  toggle(false)
                  preview(prompt)
                }
              } catch (e) {
                msg(errorText(e))
              } finally {
                wait(false)
              }
            }}
          >
            {t('Analyze', '分析')} · {skill.name}
          </button>
        )}
        <button
          disabled={scanning}
          onClick={refresh}
          title={
            manual ? t('Return to automatic analysis', '返回自动分析') : t('Refresh dependencies', '刷新依赖')
          }
        >
          <RefreshCw className={scanning ? 'spin' : ''} />
        </button>
        {!!result.length && (
          <button className="outline" onClick={() => toggle(!versions)}>
            {show ? t('Revisions', '版本') : t('Dependencies', '依赖')}
          </button>
        )}
      </div>
      {error && <p className="red">{error}</p>}
      <div className="line mapStatus">
        <small>
          {scanning ? t('Analyzing…', '正在分析…') : graph?.source}{' '}
          {!scanning && graph && ' · ' + result.length + ' ' + t('links', '条关系')}{' '}
          {included.some((r) => r.target === 'WORK') && ' · WORK → HEAD'}
        </small>
        {!!graph?.warnings?.length && (
          <small title={graph.warnings.join(' · ')}>
            {t('Partial results · hover for coverage', '部分结果 · 悬停查看范围')}
          </small>
        )}
      </div>
      {skill && included.length < 2 && (
        <p className="line">
          {t('Select at least two repositories for skill analysis.', '技能分析需至少两个仓库。')}
        </p>
      )}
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
      {included.length === 1 && (
        <details>
          <summary>{t('Advanced', '高级选项')}</summary>
          <p>{t('Imported paths and revision are unverified.', '导入路径和版本需自行核对。')}</p>
          <label className="outline">
            {t('Import dependency-cruiser JSON', '导入 dependency-cruiser JSON')}
            <input
              hidden
              type="file"
              accept=".json"
              disabled={included.length !== 1}
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                try {
                  msg('')
                  if (file.size > 8 * 1024 * 1024) throw Error('JSON exceeds 8 MiB')
                  const edges = cruiseEdges(await file.text(), included[0].repo.id)
                  if (mounted.current) apply({ source: 'dependency-cruiser · ' + file.name, edges })
                  toggle(false)
                } catch (e) {
                  msg(errorText(e))
                }
              }}
            />
          </label>
        </details>
      )}
    </div>
  )
}
