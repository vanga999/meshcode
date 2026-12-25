import type { Draft } from './evidence'
import { createRoot } from 'react-dom/client'
import { useEffect, useState, useRef } from 'react'
import {
  Puzzle,
  PanelLeft,
  Layers,
  FolderGit2,
  FileText,
  Bot,
  Plus,
  RefreshCw,
  ChevronRight,
  Sparkles,
  GitBranch,
  Trash2,
  FolderOpen,
  GitCompareArrows,
} from 'lucide-react'
import type { Config, Repo, Space, Report } from '../shared'
import { Language, load, store, useText, errorText } from './language'
import { Personal, Reviewer, Footer, type Profile } from './settings'
import { fetchRow, loaded, short, type Row } from './workspace'
import { HistoryView } from './history'
import { Explore, Review, Reports, Preview } from './review'
import { MapPanel } from './map'
import { Skills } from './skills'
import { emptyLibrary, instructions, selection, type Library } from '../skills'
import { automaticGraph, modelEdges, type Graph } from './dependencies'
import './style.css'

const defaultProfile: Profile = {
  avatar: null,
  name: 'Developer',
  theme: 'light',
  zh: navigator.language.startsWith('zh'),
}
function Root() {
  const [profile, set] = useState(() => load('profile', defaultProfile)),
    [draft, edit] = useState<Profile>()
  const [system, change] = useState(matchMedia('(prefers-color-scheme: dark)').matches)
  const current = draft ?? profile,
    dark = current.theme === 'system' ? system : current.theme === 'dark'
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)'),
      onchange = () => change(mq.matches)
    mq.addEventListener('change', onchange)
    return () => mq.removeEventListener('change', onchange)
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.lang = current.zh ? 'zh-CN' : 'en'
  }, [dark, current.zh])
  function save(p: Profile) {
    store('profile', p)
    set(p)
  }
  return (
    <Language.Provider value={current.zh}>
      <Desktop profile={profile} draft={draft} edit={edit} save={save} dark={dark} />
    </Language.Provider>
  )
}
function ChangedFilesBadge({ row }: { row: Row }) {
  const t = useText()
  const error = row.error || row.issue
  if (error) return <span className="badge red" title={error}>!</span>
  if (row.mode === 'Exclude')
    return <span className="badge" title={t('Excluded from review', '已排除出评审范围')}>—</span>
  if (!row.files)
    return <span className="badge" title={t('Counting changed files…', '正在统计变更文件…')}>…</span>

  const count = row.files.length
  const base = row.base === 'EMPTY' ? t('Empty tree', '空目录树') : short(row.base)
  const target = row.target === 'WORK' ? t('Working tree', '工作区') : short(row.target)
  return (
    <span className="badge blue" title={`${t('Comparison', '比较范围')} · ${base} → ${target}`}>
      {t(`${count} ${count === 1 ? 'file' : 'files'} changed`, `变更 ${count} 个文件`)}
    </span>
  )
}
function Desktop({
  profile,
  draft,
  edit,
  save,
  dark,
}: {
  profile: Profile
  draft?: Profile
  edit: (p?: Profile) => void
  save: (p: Profile) => void
  dark: boolean
}) {
  const t = useText(),
    [page, go] = useState(0),
    [fold, collapse] = useState(() => load('fold', false))
  const [spaces, setSpaces] = useState<Space[]>([]),
    [space, setSpace] = useState<Space>(),
    [rows, setRows] = useState<Row[]>([]),
    [focus, pick] = useState('')
  const [config, setConfig] = useState<Config>(),
    [reports, setReports] = useState<Report[]>([]),
    [active, select] = useState('')
  const [candidates, choose] = useState<Repo[]>([]),
    [selected, check] = useState<string[]>([]),
    [name, setName] = useState('')
  const [error, msg] = useState(''),
    [busy, wait] = useState(false),
    [input, preview] = useState(''),
    [reviewDraft, setDraft] = useState<Draft>(),
    [goal, setGoal] = useState('')
  const seq = useRef(0)
  const row = rows.find((r) => r.repo.id === focus) ?? rows[0]
  const visible = focus && row ? [row] : rows
  const [lib, setLibrary] = useState<Library>(() => load('skills.v1', emptyLibrary))
  const scope = space?.id ?? 'global'
  const mapId = selection(lib, scope, 'map')[0]
  const skill = lib.items.find((s) => s.id === mapId)
  const graphKey = JSON.stringify([
    scope,
    mapId,
    skill?.revision,
    visible.map((r) => [r.repo.id, r.target, r.log?.head, r.mode === 'Exclude']),
  ])
  const [cache, setCache] = useState<{ key: string; graph: Graph }>()
  const [auto, setAuto] = useState<{ key: string; graph: Graph }>()
  const [scanning, setScanning] = useState(false)
  const scanSeq = useRef(0)
  const manual = cache?.key === graphKey ? cache.graph : undefined
  const graph = manual ?? (auto?.key === graphKey ? auto.graph : undefined)
  const needsGraph = !!visible.length && (page === 0 || page === 3) && !manual
  function analyze(refresh = false) {
    const seq = ++scanSeq.current
    setScanning(true)
    automaticGraph(visible, skill ? 'manifest' : mapId, refresh)
      .then(
        (graph) => {
          if (seq === scanSeq.current) setAuto({ key: graphKey, graph })
        },
        (error) => {
          if (seq === scanSeq.current) msg(errorText(error))
        },
      )
      .finally(() => {
        if (seq === scanSeq.current) setScanning(false)
      })
  }
  useEffect(() => {
    if (needsGraph) analyze()
    else setScanning(false)
    return () => {
      scanSeq.current++
    }
  }, [needsGraph, graphKey])
  function saveLibrary(next: Library) {
    store('skills.v1', next)
    setLibrary(next)
  }
  const tabs = [
    t('Overview', '概览'),
    t('History', '历史'),
    t('Explore', '探索'),
    t('Review', '评审'),
    t('Reports', '报告'),
  ]
  function show(i: number) {
    edit()
    go(i)
    msg('')
  }
  async function resolve(work: Promise<Row[]>) {
    const id = ++seq.current
    wait(true)
    try {
      const items = await work
      const next = await Promise.all(items.map((r) => (r.files || r.issue ? r : loaded(r))))
      if (id === seq.current) setRows(next)
    } finally {
      if (id === seq.current) wait(false)
    }
  }
  function open(s?: Space, id = '', dest = 0) {
    store('space', s?.id ?? '')
    setSpace(s)
    pick(id)
    show(dest)
    setRows([])
    setGoal('')
    void resolve(Promise.all((s?.repos ?? []).map((r) => fetchRow(r))))
  }
  function update(items: Row[]) {
    const merged = rows.map((r) => {
      const next = items.find((v) => v.repo.id === r.repo.id)
      return !next || next === r ? r : { ...next, files: undefined, issue: undefined }
    })
    setRows(merged)
    void resolve(Promise.resolve(merged))
  }
  function refreshReports() {
    window.mesh('reports').then(setReports)
  }
  useEffect(() => {
    document.querySelector('#app')!.classList.toggle('fold', fold)
    store('fold', fold)
  }, [fold])
  useEffect(() => {
    const onError = (e: PromiseRejectionEvent) => msg(errorText(e.reason))
    window.addEventListener('unhandledrejection', onError)
    window.mesh('settings').then(setConfig)
    refreshReports()
    window.mesh('list').then((list) => {
      setSpaces(list)
      open(list.find((s) => s.id === load('space', '')) ?? list[0])
    })
    return () => window.removeEventListener('unhandledrejection', onError)
  }, [])
  async function add(group: boolean) {
    msg('')
    const list = await window.mesh('choose', group)
    if (!list.length) return
    choose(list)
    check(list.map((r) => r.id))
    setName(list.length === 1 ? list[0].name : '')
  }
  async function remove() {
    if (
      !space ||
      !confirm(
        t('Remove from Meshcode? Files on disk stay unchanged.', '从 Meshcode 移除？磁盘文件保持不变。'),
      )
    )
      return
    const list = await window.mesh('remove', space.id)
    setSpaces(list)
    open(list[0])
  }
  function sidebar(group: boolean) {
    return (
      <>
        <div className="label">
          <span>{group ? t('Groups', '项目组') : t('Projects', '项目')}</span>
          <button
            title={group ? t('Add group', '添加项目组') : t('Add project', '添加项目')}
            onClick={() => add(group)}
          >
            <Plus />
          </button>
        </div>
        {spaces
          .filter((s) => s.repos.length > 1 === group)
          .map((s) => (
            <div key={s.id} className="tree">
              <button
                title={s.name}
                className={space === s && !focus ? 'active' : ''}
                onClick={() => {
                  if (space !== s) open(s)
                  else {
                    pick('')
                    show(0)
                  }
                }}
              >
                {group ? <Layers /> : <FolderGit2 />}
                <span className="ell">{s.name}</span>
              </button>
              {space === s &&
                group &&
                !fold &&
                s.repos.map((r) => (
                  <button
                    className={'sub ' + (focus === r.id ? 'active' : '')}
                    key={r.id}
                    title={r.dir}
                    onClick={() => {
                      pick(r.id)
                      show(1)
                    }}
                  >
                    <FolderGit2 />
                    <span className="ell">{r.name}</span>
                  </button>
                ))}
            </div>
          ))}
      </>
    )
  }
  const workspaceName = focus ? row?.repo.name : space?.name
  function history() {
    if (!row) return null
    return (
      <>
        {rows.length > 1 && (
          <div className="bar repoTabs">
            {rows.map((r) => (
              <button key={r.repo.id} className={row === r ? 'selected' : ''} onClick={() => pick(r.repo.id)}>
                {r.repo.name}
              </button>
            ))}
          </div>
        )}
        {row.log ? (
          <>
            <button
              className="outline"
              disabled={!row.log.commits.length || row.mode === 'Exclude'}
              onClick={() =>
                preview(
                  instructions(lib, scope, ['history']) +
                    row.repo.name +
                    ' · ' +
                    t('Latest loaded commits (up to 50)', '已加载的最近提交（最多 50 条）') +
                    '\n' +
                    row
                      .log!.commits.slice(0, 50)
                      .map((c) => c.id + ' ' + c.title.slice(0, 300))
                      .join('\n'),
                )
              }
            >
              <Sparkles />
              {t('Preview history summary', '预览历史摘要')}
            </button>
            <HistoryView
              key={row.repo.id}
              r={row}
              update={(r) => update([r])}
              reload={(b, n) =>
                resolve(
                  Promise.all(
                    rows.map((r) =>
                      r === row
                        ? fetchRow(row.repo, b, n).then((next) => ({
                            ...next,
                            mode: next.error ? next.mode : r.mode,
                          }))
                        : r,
                    ),
                  ),
                )
              }
              review={() => {
                pick(row.repo.id)
                show(3)
              }}
            />
          </>
        ) : (
          <p>{row.error}</p>
        )}
      </>
    )
  }
  const reportName = [workspaceName, goal.slice(0, 52)].filter(Boolean).join(' · ')
  return (
    <>
      <aside>
        <div className="mac">
          {!fold && <span className="grow" />}
          <button aria-label={t('Toggle sidebar', '切换侧栏')} onClick={() => collapse(!fold)}>
            <PanelLeft />
          </button>
        </div>
        <div className="brand">
          <svg viewBox="0 0 32 32" style={{ strokeWidth: 3.5 }}>
            <path d="M4 25V8l12 13L28 8v17M4 17l8-9 16 17" />
          </svg>
          <span>Meshcode</span>
        </div>
        <div className="trees">
          {sidebar(true)}
          {sidebar(false)}
        </div>
        <button
          title={t('Reviewers', '评审员')}
          className={page === 5 && !draft ? 'active' : ''}
          onClick={() => show(5)}
        >
          <Bot />
          <span>{t('Reviewers', '评审员')}</span>
        </button>
        <button title="Skills" className={page === 6 && !draft ? 'active' : ''} onClick={() => show(6)}>
          <Puzzle />
          <span>Skills</span>
        </button>
        <hr />
        <Footer
          profile={profile}
          dark={dark}
          fold={fold}
          open={() => edit(draft ?? profile)}
          toggle={() => {
            const theme = dark ? 'light' : 'dark'
            if (draft) edit({ ...draft, theme })
            else save({ ...profile, theme })
          }}
        />
      </aside>
      <main>
        <header>
          <Layers />
          <strong className="ell">{workspaceName || 'Meshcode'}</strong>
          <ChevronRight />
          <nav>
            {tabs.map((n, i) => (
              <button key={i} className={!draft && page === i ? 'on' : ''} onClick={() => show(i)}>
                {n}
              </button>
            ))}
          </nav>
          <div className="grow" />
          {space && (
            <>
              <button
                title={t('Reload revisions and reset ranges', '重新读取版本并重置范围')}
                disabled={busy}
                onClick={() => open(space, focus, page)}
              >
                <RefreshCw className={busy ? 'spin' : ''} />
              </button>
              <button className="outline" onClick={() => show(2)}>
                <Sparkles />
                {t('Ask AI', '询问 AI')}
              </button>
            </>
          )}
        </header>
        <div className="content">
          {error && <p className="red">{error}</p>}
          {draft ? (
            <Personal
              profile={draft}
              preview={edit}
              close={(p) => {
                if (p) save(p)
                edit()
              }}
            />
          ) : page === 6 ? (
            <Skills lib={lib} current={space?.id} spaces={spaces} save={saveLibrary} />
          ) : page === 5 && config ? (
            <Reviewer saved={setConfig} config={config} />
          ) : page === 4 ? (
            <Reports {...{ reports, active, select, refresh: refreshReports }} />
          ) : !space ? (
            <div className="welcome">
              <FolderOpen />
              <h1>{t('Open a Git workspace', '打开 Git 工作区')}</h1>
              <p>
                {t(
                  'Select a single repository or discover repositories in a parent folder.',
                  '选择一个仓库，或从父目录发现多个仓库。',
                )}
              </p>
              <div className="row">
                <button className="primary" onClick={() => add(false)}>
                  <Plus />
                  {t('Add project', '添加项目')}
                </button>
                <button className="outline" onClick={() => add(true)}>
                  <Layers />
                  {t('Add group', '添加项目组')}
                </button>
              </div>
            </div>
          ) : !row ? (
            <p>…</p>
          ) : page === 1 ? (
            history()
          ) : page === 2 ? (
            <Explore
              key={JSON.stringify(visible.map((r) => [r.repo.id, r.target, r.mode]))}
              rows={visible}
              preview={(s) => preview(instructions(lib, scope, ['explore']) + s)}
            />
          ) : page === 3 ? (
            <Review
              scanning={scanning || (!graph && needsGraph)}
              lib={lib}
              scope={scope}
              graph={graph}
              key={focus || space.id}
              rows={visible}
              change={update}
              space={focus || space.id}
              {...{ goal, setGoal }}
              preview={(text, details) => {
                setDraft(details)
                preview(text)
              }}
            />
          ) : (
            <>
              <div className="title">
                <div className="grow">
                  <h1>{workspaceName}</h1>
                  <p>
                    {visible.length} {t('repositories', '个仓库')} ·{' '}
                    {visible.reduce((s, r) => s + (r.files?.length ?? 0), 0)}{' '}
                    {t('changed files in selected ranges', '个文件发生变化')}
                  </p>
                </div>
                {!focus && (
                  <button title={t('Remove workspace', '移除工作区')} onClick={remove}>
                    <Trash2 />
                  </button>
                )}
                <button className="outline" onClick={() => show(1)}>
                  <GitBranch />
                  {tabs[1]}
                </button>
                <button className="primary" onClick={() => show(3)}>
                  <Plus />
                  {t('New review', '新建评审')}
                </button>
              </div>
              <MapPanel
                key={graphKey}
                skill={skill}
                scanning={scanning}
                refresh={() => {
                  if (manual) setCache(undefined)
                  else analyze(true)
                }}
                graph={graph}
                manual={!!manual}
                preview={preview}
                apply={(g) => setCache({ key: graphKey, graph: g })}
                rows={visible}
                open={(id) => {
                  pick(id)
                  show(1)
                }}
              />
              <div className="bottom">
                <section className="panel">
                  <div className="bar">
                    <h2>{t('Repositories', '仓库')}</h2>
                  </div>
                  {visible.map((r) => (
                    <div
                      key={r.repo.id}
                      className="line click"
                      onClick={() => {
                        pick(r.repo.id)
                        show(1)
                      }}
                    >
                      <GitBranch />
                      <b className="ell" title={r.repo.name}>{r.repo.name}</b>
                      <div className="grow" />
                      <small className="ell" title={r.log?.current || r.error}>
                        {r.log?.current || r.error}
                      </small>
                      <ChangedFilesBadge row={r} />
                      <ChevronRight />
                    </div>
                  ))}
                </section>
                <section className="panel">
                  <div className="bar">
                    <h2>{t('Recent reviews', '最近评审')}</h2>
                  </div>
                  {reports.slice(0, 5).map((r) => (
                    <div
                      className="line click"
                      key={r.id}
                      onClick={() => {
                        select(r.id)
                        show(4)
                      }}
                    >
                      <FileText />
                      <span className="ell">{r.name}</span>
                    </div>
                  ))}
                  {!reports.length && (
                    <div className="padded">
                      <GitCompareArrows />
                      <p>
                        {t(
                          'Compare revisions to prepare your first report.',
                          '对比版本，准备第一份评审报告。',
                        )}
                      </p>
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      </main>
      {input && config && (
        <Preview
          input={input}
          draft={reviewDraft}
          name={
            page === 0
              ? workspaceName + ' · Dependency map'
              : page === 1
                ? workspaceName + ' · History'
                : page === 2
                  ? workspaceName + ' · Q&A'
                  : reportName
          }
          config={config}
          close={() => {
            setDraft(undefined)
            preview('')
          }}
          done={(r) => {
            setDraft(undefined)
            preview('')
            setReports([r, ...reports])
            if (page === 0 && skill) {
              try {
                setCache({
                  key: graphKey,
                  graph: {
                    source: skill.name + ' @ ' + skill.revision + ' · AI',
                    edges: modelEdges(r.body, visible),
                  },
                })
                msg('')
              } catch {
                msg(
                  t(
                    'Invalid dependency JSON. Kept the previous map. Response saved in reports.',
                    '依赖结果格式无效，保留原图。回复已保存到报告。',
                  ),
                )
              }
              return
            }
            select(r.id)
            show(4)
          }}
        />
      )}
      {candidates.length > 0 && (
        <div className="overlay">
          <section className="panel padded stack">
            <h2>{t('Add workspace', '添加工作区')}</h2>
            <input
              placeholder={t('Name', '名称')}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="choices">
              {candidates.map((r) => (
                <label className="line" key={r.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(r.id)}
                    onChange={(e) =>
                      check(e.target.checked ? [...selected, r.id] : selected.filter((id) => id !== r.id))
                    }
                  />
                  {r.dir}
                </label>
              ))}
            </div>
            <div className="actions">
              <button onClick={() => choose([])}>{t('Cancel', '取消')}</button>
              <button
                className="primary"
                disabled={!selected.length || !name.trim()}
                onClick={async () => {
                  const list = await window.mesh('add', { ids: selected, name })
                  setSpaces(list)
                  choose([])
                  open(list.at(-1))
                }}
              >
                {t('Add', '添加')}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('app')!).render(<Root />)
