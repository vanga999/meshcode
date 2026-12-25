import { useEffect, useRef, useState } from 'react'
import { Bot, Eye, Download, Trash2, Search } from 'lucide-react'
import { errorText, useText, store, load } from './language'
import { allowed, short, find, type Row, type Snapshot } from './workspace'
import { collect, trace, type Draft } from './evidence'
import { type Graph } from './dependencies'
import { instructions, modules, selection, reviewSlots, type Library, type Binding } from '../skills'
import { Choices } from './skills'
import { RefSelect } from './history'
import type { Config, Report } from '../shared'

export function Review({
  lib,
  scope,
  graph,
  scanning,
  rows,
  change,
  space,
  preview,
  goal,
  setGoal,
}: {
  lib: Library
  scope: string
  graph?: Graph
  scanning: boolean
  rows: Row[]
  change: (v: Row[]) => void
  space: string
  preview: (v: string, details: Draft) => void
  goal: string
  setGoal: (s: string) => void
}) {
  const t = useText(),
    [term, setTerm] = useState(''),
    [busy, wait] = useState(false),
    [error, msg] = useState(''),
    [extras, include] = useState(new Set<string>())
  const [pinned, pin] = useState(new Set<string>())
  const preparation = useRef<AbortController | null>(null)
  useEffect(() => () => preparation.current?.abort(), [])
  const [deep, setDeep] = useState(false)
  const [override, configure] = useState<Binding>({})
  const key = 'snapshots.' + space,
    [snaps, save] = useState<Snapshot[]>(() => load(key, [])),
    [label, name] = useState('')
  const patch = (r: Row, d: Partial<Row>) => change(rows.map((v) => (r === v ? { ...v, ...d } : v)))
  const ready =
    rows.some(
      (r) =>
        r.mode === 'Review' &&
        r.files?.some((f) => allowed(f.path) && (!f.newFile || extras.has(r.repo.id + f.path))),
    ) && rows.every((r) => r.mode === 'Exclude' || (r.files && !r.issue))
  function snapshot() {
    const refs = Object.fromEntries(
      rows.filter((r) => r.mode !== 'Exclude').map((r) => [r.repo.id, r.target]),
    )
    const next = [...snaps, { name: label.trim(), refs }]
    store(key, next)
    save(next)
    name('')
  }
  function apply(side: 'base' | 'target', index: number) {
    const s = snaps[index]
    if (!s) return
    if (rows.some((r) => r.mode !== 'Exclude' && !s.refs[r.repo.id])) {
      msg(t('Snapshot missing a repository. Exclude it first.', '快照缺少仓库，请先排除该仓库。'))
      return
    }
    msg('')
    change(rows.map((r) => (r.mode === 'Exclude' ? r : { ...r, [side]: s.refs[r.repo.id] })))
  }
  return (
    <>
      {busy && (
        <button onClick={() => preparation.current?.abort()}>{t('Cancel preparation', '取消准备')}</button>
      )}
      <fieldset className="stack" disabled={busy}>
        <h1>{t('New review', '新建评审')}</h1>
        <div className="panel">
          <div className="bar">
            <h2>{t('Compare revisions', '版本对比')}</h2>
            <span className="grow" />
            {(['base', 'target'] as const).map((side) => (
              <select key={side} value="" onChange={(e) => apply(side, Number(e.target.value))}>
                <option value="" disabled>
                  {side === 'base' ? t('Base snapshot', '基线快照') : t('Target snapshot', '目标快照')}
                </option>
                {snaps.map((s, i) => (
                  <option key={i} value={i}>
                    {s.name}
                  </option>
                ))}
              </select>
            ))}
            <button
              className="outline"
              onClick={() => change(rows.map((r) => ({ ...r, target: r.log?.head || 'WORK' })))}
            >
              {t('Latest HEAD', '本地最新 HEAD')}
            </button>
          </div>
          <div className="line head tabular">
            <span>{t('Repository', '仓库')}</span>
            <span>{t('Mode', '模式')}</span>
            <span>{t('Base', '基线')}</span>
            <span>{t('Target', '目标')}</span>
            <span>{t('Files', '文件')}</span>
          </div>
          {rows.map((r) => (
            <div key={r.repo.id}>
              <div className="line tabular">
                <b className="ell" title={r.repo.dir}>
                  {r.repo.name}
                </b>
                <select
                  aria-label={r.repo.name + ' mode'}
                  disabled={!r.log}
                  value={r.mode}
                  onChange={(e) => patch(r, { mode: e.target.value as Row['mode'] })}
                >
                  {['Review', 'Context', 'Exclude'].map((m, i) => (
                    <option key={m} value={m}>
                      {t(m, ['评审', '上下文', '排除'][i])}
                    </option>
                  ))}
                </select>
                {r.mode !== 'Exclude' && (
                  <>
                    {r.mode === 'Review' ? (
                      <RefSelect base r={r} change={(base) => patch(r, { base })} />
                    ) : (
                      <span>—</span>
                    )}
                    <RefSelect r={r} change={(target) => patch(r, { target })} />
                    <small>{r.mode === 'Context' ? '—' : (r.files?.length ?? '…')}</small>
                  </>
                )}
              </div>
              {(r.issue || r.error) && <p className="red">{r.issue || r.error}</p>}
              {r.mode === 'Review' && !!r.files?.length && (
                <details>
                  <summary>{t('Prioritize changed files', '优先纳入变更文件')}</summary>
                  <div className="choices">
                    {r.files
                      .filter((f) => allowed(f.path) && (!f.newFile || extras.has(r.repo.id + f.path)))
                      .map((f) => {
                        const key = r.repo.id + f.path
                        return (
                          <label className="row" key={key}>
                            <input
                              type="checkbox"
                              checked={pinned.has(key)}
                              onChange={(e) => {
                                const next = new Set(pinned)
                                if (e.target.checked) next.add(key)
                                else next.delete(key)
                                pin(next)
                              }}
                            />
                            {f.path}
                          </label>
                        )
                      })}
                  </div>
                </details>
              )}
              {r.mode === 'Review' && r.files?.some((f) => f.newFile) && (
                <details>
                  <summary>{t('Include untracked files', '选择未跟踪文件')}</summary>
                  {r.files
                    .filter((f) => f.newFile && allowed(f.path))
                    .map((f) => {
                      const id = r.repo.id + f.path
                      return (
                        <label className="row" key={id}>
                          <input
                            type="checkbox"
                            checked={extras.has(id)}
                            onChange={(e) => {
                              const n = new Set(extras)
                              if (e.target.checked) n.add(id)
                              else n.delete(id)
                              include(n)
                            }}
                          />
                          {f.path}
                        </label>
                      )
                    })}
                </details>
              )}
            </div>
          ))}
          <div className="bar">
            <input
              maxLength={64}
              placeholder={t('Target snapshot name', '目标快照名称')}
              value={label}
              onChange={(e) => name(e.target.value)}
            />
            <button
              className="outline"
              disabled={
                !label.trim() ||
                snaps.some((s) => s.name === label.trim()) ||
                !rows.some((r) => r.mode !== 'Exclude') ||
                rows.some((r) => r.mode !== 'Exclude' && r.target === 'WORK')
              }
              onClick={snapshot}
            >
              {t('Save snapshot', '保存快照')}
            </button>
          </div>
        </div>
        <section className="panel">
          <div className="bar">
            <h2>Skills</h2>
            <span className="grow" />
            <small>{t('This review only · One combined report', '仅本次评审 · 合并为一份报告')}</small>
          </div>
          <div className="line">
            {scanning
              ? t('Analyzing dependencies…', '正在分析依赖…')
              : graph
                ? t('Dependency evidence', '依赖证据') +
                  ' · ' +
                  graph.source +
                  ' · ' +
                  graph.edges.length +
                  (graph.warnings?.length ? ' · ' + t('Partial results', '部分结果') : '')
                : t('No dependency data', '暂无依赖数据')}
          </div>
          {reviewSlots.map((slot) => (
            <div key={slot} className="line skillLine">
              <b>{t(modules[slot][0], modules[slot][1])}</b>
              <Choices
                slot={slot}
                lib={lib}
                ids={override[slot] ?? selection(lib, scope, slot)}
                change={(ids) => configure({ ...override, [slot]: ids })}
              />
            </div>
          ))}
        </section>
        <section className="panel padded">
          <div className="bar">
            <h2>{t('Review mode', '评审模式')}</h2>
            <select
              aria-label={t('Review mode', '评审模式')}
              value={deep ? 'deep' : 'quick'}
              onChange={(e) => setDeep(e.target.value === 'deep')}
            >
              <option value="quick">{t('Quick · one request', '快速评审 · 单次请求')}</option>
              <option value="deep">{t('Deep · read-only agent', '深度评审 · 只读 Agent')}</option>
            </select>
          </div>
          {deep && (
            <p>
              {t(
                'Request up to two additional model-guided searches. Inspect each addition before sending.',
                '可让模型提出最多两轮补充检索，每轮独立调用模型。新增源码经预览后再发送。',
              )}
            </p>
          )}
          <h2>{t('Business requirement', '业务要求')}</h2>
          <textarea
            rows={3}
            maxLength={3000}
            placeholder={t('What must continue working?', '哪些业务行为必须保持兼容？')}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
          />
          <input
            value={term}
            maxLength={120}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={t(
              'Optional symbol or API route to trace across repositories',
              '跨仓搜索的方法名或接口路径，可选',
            )}
          />
          <p>
            {t(
              'Cross-repository matches include nearby lines. Worktree searches use HEAD. Check the sample before sending.',
              '跨仓检索包含命中行及附近源码。工作区检索使用 HEAD。发送前请核对样本。',
            )}
          </p>
          <div className="actions">
            {!ready && <small>{t('Select a changed range', '请选择包含变更的版本范围')}</small>}
            <button
              className="primary"
              disabled={!ready || scanning || term.trim().length === 1}
              onClick={async () => {
                wait(true)
                msg('')
                try {
                  const active = new AbortController()
                  preparation.current = active
                  const { prompt, ...details } = await collect(
                    rows,
                    goal,
                    term,
                    t('en', 'zh') === 'zh',
                    extras,
                    graph,
                    pinned,
                    active.signal,
                  )
                  active.signal.throwIfAborted()
                  preview(instructions(lib, scope, reviewSlots, override) + prompt, { ...details, deep })
                } catch (e) {
                  msg(errorText(e))
                } finally {
                  wait(false)
                }
              }}
            >
              <Eye />
              {busy ? '…' : t('Preview review', '预览评审')}
            </button>
          </div>
        </section>
        {error && <p className="red">{error}</p>}
      </fieldset>
    </>
  )
}

export function Explore({ rows, preview }: { rows: Row[]; preview: (s: string) => void }) {
  const t = useText(),
    [term, set] = useState(''),
    [result, output] = useState(''),
    [q, ask] = useState(''),
    [busy, wait] = useState(false)
  return (
    <div className="stack">
      <h1>{t('Explore code', '探索代码')}</h1>
      <p>
        {t(
          'Search tracked source at selected targets. Working trees use HEAD. Excluded projects are skipped.',
          '在所选目标版本中搜索已跟踪源码，工作区使用 HEAD，跳过已排除的项目。',
        )}
      </p>
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault()
          wait(true)
          output(await find(rows, term.trim()))
          wait(false)
        }}
      >
        <input
          maxLength={120}
          disabled={busy}
          placeholder={t('Symbol, endpoint or business term', '方法名、接口或业务关键词')}
          value={term}
          onChange={(e) => {
            set(e.target.value)
            output('')
          }}
        />
        <button className="outline" disabled={busy || term.trim().length < 2}>
          <Search />
          {busy ? '…' : t('Search', '搜索')}
        </button>
      </form>
      {result && <pre className="panel prose">{result}</pre>}
      <textarea
        maxLength={3000}
        rows={3}
        placeholder={t('Ask a question about these matches', '围绕搜索结果提问')}
        value={q}
        onChange={(e) => ask(e.target.value)}
      />
      <button
        className="primary"
        disabled={!q.trim() || !result}
        onClick={() => preview(q + '\n\nPartial text matches · ' + term + '\n' + result.slice(0, 54000))}
      >
        {t('Preview question', '预览问题')}
      </button>
    </div>
  )
}

export function Preview({
  draft,
  input,
  config,
  close,
  done,
  name,
}: {
  draft?: Draft
  input: string
  config: Config
  close: () => void
  done: (r: Report) => void
  name: string
}) {
  const t = useText(),
    [text, set] = useState(input),
    [busy, wait] = useState(false),
    [error, msg] = useState('')
  const [round, setRound] = useState(0)
  const [sufficient, finish] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const invalid = !text.trim() || text.length > 65000
  async function investigate() {
    if (!draft?.deep || round >= 2 || invalid) return
    const active = new AbortController()
    controller.current = active
    wait(true)
    msg('')
    try {
      const queries = await window.mesh('plan', text)
      active.signal.throwIfAborted()
      if (!queries.length) {
        finish(true)
        return
      }
      const result = await trace(draft.scope, queries, Math.min(5500, 64000 - text.length), active.signal)
      setRound(round + 1)
      set(text + '\n\n## Agent · ' + (round + 1) + '\n' + result.text)
      requestAnimationFrame(() => {
        editor.current?.focus()
        editor.current?.setSelectionRange(text.length, text.length)
        if (editor.current) editor.current.scrollTop = editor.current.scrollHeight
      })
    } catch (e) {
      msg(errorText(e))
    } finally {
      controller.current = null
      wait(false)
    }
  }
  return (
    <div className="overlay">
      <section className="panel padded stack">
        <h2>{t('Review input', '评审输入')}</h2>
        <div className="row">
          <Bot />
          {config.kind} · {config.model || 'Default'} · {config.address}
        </div>
        <p>
          {t(
            'Check for sensitive content. Agents may use the cloud. The input and response will be stored locally in plain text.',
            '请检查敏感内容。本地 Agent 也可能联网。输入和回复会以明文保存在本机。',
          )}
        </p>
        {draft && (
          <details>
            <summary>
              {t('Initial diff coverage · full / partial / omitted', '初始差异覆盖 · 完整 / 截断 / 省略')}
              {' · '}
              {draft.coverage.reduce((n, c) => n + c.full, 0)} /{' '}
              {draft.coverage.reduce((n, c) => n + c.partial, 0)} /{' '}
              {draft.coverage.reduce((n, c) => n + c.omitted.length, 0)}
            </summary>
            {draft.coverage.map((c, i) => (
              <div key={i}>
                <b>{c.name}</b> · {c.full} / {c.partial} / {c.omitted.length}
                {c.partial > 0 && (
                  <div className="prose">
                    {t('Partial', '截断')} · {c.truncated.join(' · ')}
                  </div>
                )}
                <div className="prose">
                  {t('Omitted', '省略')} · {c.omitted.slice(0, 40).join(' · ')}
                  {c.omitted.length > 40 && ' …'}
                </div>
              </div>
            ))}
          </details>
        )}
        {draft?.deep && (
          <small>
            {t('Agent searches', 'Agent 补充检索')} · {round}/2 ·{' '}
            {sufficient
              ? t('No further queries proposed', '模型未提出更多检索词')
              : t(
                  'Each search sends this input. Review appended excerpts before the next request.',
                  '每次检索会将当前输入发给模型。下次发送前请检查末尾追加的源码。',
                )}
          </small>
        )}
        <textarea
          ref={editor}
          className="mono"
          disabled={busy}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        <small className={text.length > 65000 ? 'red' : ''}>
          {text.length} / 65000{' '}
          {text.length > 65000 &&
            t('Shorten the input or select fewer skills.', '请缩短输入或减少所选技能。')}
        </small>
        {error && <p className="red">{error}</p>}
        <div className="actions">
          {busy ? (
            <button
              onClick={() => {
                controller.current?.abort()
                void window.mesh('cancel')
              }}
            >
              {t('Cancel request', '取消请求')}
            </button>
          ) : (
            <>
              <button onClick={close}>{t('Back', '返回')}</button>
              {draft?.deep && !sufficient && round < 2 && (
                <button className="outline" disabled={invalid || text.length > 63000} onClick={investigate}>
                  {text.length > 63000
                    ? t('Shorten to 63,000 first', '请先缩短至 63000 字符')
                    : t('Send & search', '发送并补充检索')}
                </button>
              )}
              <button
                className="primary"
                disabled={invalid}
                onClick={async () => {
                  wait(true)
                  try {
                    done(await window.mesh('review', { name: name.slice(0, 200), prompt: text }))
                  } catch (e) {
                    msg(errorText(e))
                    wait(false)
                  }
                }}
              >
                {t('Send & review', '发送并评审')}
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  )
}

function ReportBody({ body }: { body: string }) {
  return (
    <div className="prose report">
      {body.split(/(```[\s\S]*?```)/).map((part, i) => {
        if (i % 2) return <pre key={i}>{part.slice(3, -3)}</pre>
        return (
          <div key={i}>
            {part.split('\n').map((line, j) => {
              const heading = line.match(/^#{1,6}\s+(.+)/)
              if (heading) return <h2 key={j}>{heading[1]}</h2>
              return (
                <div key={j}>
                  {line
                    .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
                    .map((s, k) =>
                      k % 2 ? (
                        s.startsWith('*') ? (
                          <strong key={k}>{s.slice(2, -2)}</strong>
                        ) : (
                          <code key={k}>{s.slice(1, -1)}</code>
                        )
                      ) : (
                        s
                      ),
                    )}
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
export function Reports({
  reports,
  active,
  select,
  refresh,
}: {
  reports: Report[]
  active: string
  select: (s: string) => void
  refresh: () => void
}) {
  const t = useText(),
    r = reports.find((r) => r.id === active) ?? reports[0]
  return (
    <div className="stack">
      <h1>{t('Review reports', '评审报告')}</h1>
      {!r ? (
        <p>{t('Completed reviews will appear here.', '评审完成后会在这里显示。')}</p>
      ) : (
        <>
          <div className="row">
            <select className="grow" value={r.id} onChange={(e) => select(e.target.value)}>
              {reports.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} · {new Date(v.date).toLocaleString()} · {short(v.id)}
                </option>
              ))}
            </select>
            <button className="outline" onClick={() => window.mesh('exportReport', r.id)}>
              <Download />
              {t('Export with input', '导出含输入的报告')}
            </button>
            <button
              onClick={async () => {
                if (confirm(t('Delete this report?', '删除这份报告？'))) {
                  await window.mesh('deleteReport', r.id)
                  refresh()
                }
              }}
            >
              <Trash2 />
            </button>
          </div>
          <div className="panel">
            <div className="bar">
              <b>{r.reviewer}</b>
              <small>{t('AI output · Verify citations manually', 'AI 输出 · 需人工核对证据')}</small>
            </div>
            <ReportBody body={r.body} />
          </div>
          <details>
            <summary>{t('Review input', '评审输入')}</summary>
            <pre className="prose">{r.source}</pre>
          </details>
        </>
      )}
    </div>
  )
}
