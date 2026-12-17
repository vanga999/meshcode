import { useState, useEffect, useMemo } from 'react'
import { GitBranch, Columns2, ChevronRight } from 'lucide-react'
import { lanes, revisions, short, range, type Row } from './workspace'
import { useText, errorText } from './language'

export function RefSelect({
  r,
  base = false,
  change,
}: {
  r: Row
  base?: boolean
  change: (v: string) => void
}) {
  return (
    <select
      disabled={!r.log}
      aria-label={r.repo.name + (base ? ' Base' : ' Target')}
      value={base ? r.base : r.target}
      onChange={(e) => change(e.target.value)}
    >
      {revisions(r, base).map(([v, n]) => (
        <option key={v} value={v}>
          {n}
        </option>
      ))}
    </select>
  )
}
export function Diff({ source, split }: { source: string; split: boolean }) {
  let a = 0,
    b = 0
  const lines: { left: string; right: string; kind: string; n: string }[] = []
  let dels: string[] = [],
    adds: string[] = []
  function flush() {
    for (let i = 0; i < Math.max(adds.length, dels.length); i++)
      lines.push({ left: dels[i] || '', right: adds[i] || '', kind: 'pair', n: '' })
    dels = []
    adds = []
  }
  for (const l of source.split('\n')) {
    const h = l.match(/^@@ -(\d+).*?\+(\d+)/)
    if (h) {
      a = Number(h[1])
      b = Number(h[2])
    }
    const kind =
      l.startsWith('+') && !l.startsWith('+++ ')
        ? 'add'
        : l.startsWith('-') && !l.startsWith('--- ')
          ? 'del'
          : ''
    const left = l.startsWith(' ') || kind === 'del' ? String(a++) : ''
    const right = l.startsWith(' ') || kind === 'add' ? String(b++) : ''
    if (split && kind) {
      ;(kind === 'del' ? dels : adds).push((left || right).padStart(4) + '  ' + l)
      continue
    }
    flush()
    lines.push({
      left: l,
      right: l,
      kind: h ? 'hunk' : kind,
      n: left.padStart(4) + ' ' + right.padStart(4) + '  ',
    })
  }
  flush()
  return (
    <div className="patch">
      <pre>
        {lines.map((l, i) =>
          split ? (
            <div key={i} className="pair">
              <span className={l.kind === 'pair' && l.left ? 'del' : l.kind}>
                {l.n}
                {l.left}
              </span>
              <span className={l.kind === 'pair' && l.right ? 'add' : l.kind}>
                {l.n}
                {l.right}
              </span>
            </div>
          ) : (
            <span key={i} className={l.kind}>
              {l.n}
              {l.left}
            </span>
          ),
        )}
      </pre>
    </div>
  )
}
export function HistoryView({
  r,
  update,
  reload,
  review,
}: {
  r: Row
  update: (r: Row) => void
  reload: (branch: string, n: number) => void
  review: () => void
}) {
  const t = useText(),
    log = r.log!,
    [file, setFile] = useState(''),
    [diff, show] = useState(''),
    [split, toggle] = useState(false),
    [q, filter] = useState('')
  const files = r.files ?? [],
    selected = files.find((f) => f.path === file) ?? files[0]
  useEffect(() => {
    let active = true
    show('')
    if (selected)
      window.mesh('patch', { ...range(r), file: selected.path }).then(
        (d) => {
          if (active) show(d || '∅')
        },
        (e) => {
          if (active) show(errorText(e))
        },
      )
    return () => {
      active = false
    }
  }, [r, selected])
  const graph = useMemo(() => lanes(log), [log])
  const width = Math.max(55, ...graph.map((g) => g.width * 14 + 10))
  return (
    <div className="stack">
      <div className="row">
        <GitBranch />
        <select style={{ maxWidth: '26%' }} value={r.branch} onChange={(e) => reload(e.target.value, 150)}>
          <option value="HEAD">HEAD · {log.current}</option>
          {log.branches.map((b) => (
            <option key={b} value={b}>
              {b.replace(/^refs\/(heads\/)?/, '')}
            </option>
          ))}
        </select>
        <input
          className="grow"
          placeholder={t('Filter commits', '筛选提交')}
          value={q}
          onChange={(e) => filter(e.target.value)}
        />
        <button
          className={'outline ' + (r.target === 'WORK' ? 'selected' : '')}
          onClick={() => update({ ...r, base: log.head || 'EMPTY', target: 'WORK' })}
        >
          {t('Working tree', '工作区')}
        </button>
        <button className="primary" onClick={review}>
          {t('Review changes', '评审变更')}
        </button>
      </div>
      <div className="panel commits">
        {log.commits.map((c, i) => {
          const { lane, incoming, lines } = graph[i]
          if (q && ![c.id, c.title, c.author, c.refs].join(' ').toLowerCase().includes(q.toLowerCase()))
            return null
          return (
            <div
              key={c.id}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.click()
              }}
              style={{ gridTemplateColumns: width + 'px minmax(0,1fr) 14% 80px 85px' }}
              className={
                'line history click ' + (c.id === r.target ? 'selected' : c.id === r.base ? 'base' : '')
              }
              title={c.title + ' · ' + t('Shift-click for base', 'Shift 点击设为基线')}
              onClick={(e) =>
                update(
                  e.shiftKey ? { ...r, base: c.id } : { ...r, target: c.id, base: c.parents[0] || 'EMPTY' },
                )
              }
            >
              <svg style={{ width }}>
                {!q && incoming && <path d={'M' + (lane * 14 + 8) + ' 0 V20'} stroke="var(--accent)" />}
                {!q &&
                  lines.map(([x, y], j) => (
                    <path
                      key={j}
                      stroke={['var(--accent)', 'var(--blue)', 'var(--green)', 'var(--violet)'][x % 4]}
                      d={'M' + (x * 14 + 8) + (x === lane ? ' 20 L' : ' 0 V20 L') + (y * 14 + 8) + ' 40'}
                    />
                  ))}
                <circle cx={lane * 14 + 8} cy="20" r="4.5" fill="var(--bg)" stroke="var(--accent)" />
              </svg>
              <span className="ell">
                {c.refs && <b className="blue">{c.refs} </b>}
                {c.title}
              </span>
              <small className="ell">{c.author}</small>
              <code>{short(c.id)}</code>
              <small>{c.date.slice(0, 10)}</small>
            </div>
          )
        })}
        {!log.commits.length && <p className="padded">{t('No commits', '暂无提交')}</p>}
        {log.commits.length >= 150 && log.commits.length < 2000 && (
          <button onClick={() => reload(r.branch, 2000)}>{t('Load more', '加载更多')}</button>
        )}
      </div>
      <div className="row revision">
        <b>{t('Compare', '对比')}</b>
        <RefSelect r={r} base change={(base) => update({ ...r, base })} />
        <ChevronRight />
        <RefSelect r={r} change={(target) => update({ ...r, target })} />
        <span className="grow" />
        <button className="outline" onClick={() => toggle(!split)}>
          <Columns2 />
          {split ? t('Unified', '统一') : t('Split', '并排')}
        </button>
      </div>
      <div className="panel two">
        <div className="filelist">
          <div className="bar">
            <b>
              {t('Files', '文件')} · {files.length}
            </b>
          </div>
          {files.map((f) => (
            <div
              key={f.path}
              className={'click path ' + (selected === f ? 'selected' : '')}
              title={f.path}
              onClick={() => setFile(f.path)}
            >
              <div className="ell" dir="rtl">
                <bdi>{f.path}</bdi>
              </div>
              <small>
                {f.newFile ? (
                  t('Untracked', '未跟踪')
                ) : (
                  <>
                    <span className="green">+{f.add}</span> <span className="red">−{f.del}</span>{' '}
                    {f.staged && t('Staged ', '已暂存 ')}
                    {f.unstaged && t('Unstaged', '未暂存')}
                  </>
                )}
              </small>
            </div>
          ))}
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="bar">
            <code className="ell">
              {r.issue ?? selected?.path ?? (r.files ? t('No changes', '没有差异') : '…')}
            </code>
          </div>
          <Diff source={diff} split={split} />
        </div>
      </div>
    </div>
  )
}
