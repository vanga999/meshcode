import { useState } from 'react'
import {
  modules,
  slots,
  selection,
  removeSkill,
  type Slot,
  type Library,
  type Candidate,
  type Binding,
} from '../skills'
import { useText, errorText } from './language'
import type { Space } from '../shared'

export function Choices({
  lib,
  slot,
  ids,
  change,
}: {
  lib: Library
  slot: Slot
  ids: string[]
  change: (ids: string[]) => void
}) {
  const t = useText()
  const multi = ['review', 'impact', 'security', 'business'].includes(slot)
  const options = [
    { id: 'default', name: slot === 'map' ? t('Automatic', '自动匹配') : t('Built-in', '内置') },
    ...(slot === 'map'
      ? [
          { id: 'cruise', name: 'dependency-cruiser' },
          { id: 'manifest', name: t('Manifests only', '仅清单匹配') },
        ]
      : []),
    ...lib.items.filter((s) => !s.disabled),
  ]
  if (!multi)
    return (
      <select
        aria-label={t(modules[slot][0], modules[slot][1])}
        value={ids[0]}
        onChange={(e) => change([e.target.value])}
      >
        {options.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    )
  return (
    <div className="skillOptions">
      {options.map((s) => (
        <label key={s.id}>
          <input
            type="checkbox"
            checked={ids.includes(s.id)}
            disabled={slot !== 'security' && ids.length === 1 && ids[0] === s.id}
            onChange={(e) => change(e.target.checked ? [...ids, s.id] : ids.filter((id) => id !== s.id))}
          />
          {s.name}
        </label>
      ))}
    </div>
  )
}

export function Skills({
  lib,
  save,
  spaces,
  current,
}: {
  lib: Library
  save: (v: Library) => void
  spaces: Space[]
  current?: string
}) {
  const t = useText()
  const [scope, setScope] = useState(current ?? 'global'),
    [url, setURL] = useState(''),
    [pending, set] = useState<Candidate>(),
    [error, msg] = useState(''),
    [busy, wait] = useState(false)
  const bindings = lib.scopes[scope] ?? {}
  function bind(slot: Slot, ids?: string[]) {
    const next: Binding = { ...bindings }
    if (ids) next[slot] = ids
    else delete next[slot]
    save({ ...lib, scopes: { ...lib.scopes, [scope]: next } })
  }
  async function read(source: string) {
    wait(true)
    msg('')
    set(undefined)
    try {
      set((await window.mesh('importSkill', source)) ?? undefined)
    } catch (e) {
      msg(errorText(e))
    } finally {
      wait(false)
    }
  }
  const existing = lib.items.find((s) => s.name === pending?.name)
  const [updating, update] = useState('')
  return (
    <div className="stack skills">
      <div className="row">
        <h1>Skills</h1>
        <div className="grow" />
        <select aria-label={t('Scope', '配置范围')} value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="global">{t('Global defaults', '全局默认')}</option>
          {spaces.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <section className="panel">
        <div className="bar">
          <h2>{t('Module settings', '模块配置')}</h2>
          <span className="grow" />
          <small>{t('Saved automatically · Changes apply to new previews', '自动保存 · 下次预览生效')}</small>
        </div>
        {slots.map((slot) => (
          <div className="line skillLine" key={slot}>
            <b>{t(modules[slot][0], modules[slot][1])}</b>
            <Choices
              lib={lib}
              slot={slot}
              ids={selection(lib, scope, slot)}
              change={(ids) => bind(slot, ids)}
            />
            {scope !== 'global' && (
              <button disabled={!bindings[slot]} onClick={() => bind(slot)}>
                {bindings[slot] ? t('Reset to global', '恢复全局') : t('Inherited', '继承全局')}
              </button>
            )}
          </div>
        ))}
      </section>
      <section className="panel padded stack">
        <div className="row">
          <h2>
            {t('Skill library', '技能库')} · {lib.items.length}
          </h2>
          <span className="grow" />
          <button
            className="outline"
            disabled={busy}
            onClick={() => {
              update('')
              void read('')
            }}
          >
            {t('Import folder', '导入文件夹')}
          </button>
        </div>
        <p>
          {t(
            'Select a Codex or Claude skill folder, or fetch a public GitHub SKILL.md. Only instructions are imported. Scripts, references and tools are disabled. Inspect before sending to a reviewer.',
            '选择 Codex 或 Claude 技能目录，或从公开 GitHub 地址读取 SKILL.md。仅导入指令，不运行脚本、不读取附属资料、不启用工具。发送给评审员前请核对内容。',
          )}
        </p>
        <div className="row">
          <input
            aria-label="GitHub URL"
            placeholder="https://github.com/owner/repo/tree/main/skills/example"
            value={url}
            onChange={(e) => setURL(e.target.value)}
          />
          <button
            className="primary"
            disabled={busy || !url.trim()}
            onClick={() => {
              update('')
              void read(url.trim())
            }}
          >
            {t('Fetch preview', '获取预览')}
          </button>
        </div>
        <div className="skillOptions">
          <small>{t('Community examples · preview instructions only', '社区示例 · 仅预览指令')}</small>
          {['find-bugs', 'code-review'].map((name) => (
            <button
              key={name}
              className="outline"
              disabled={busy}
              onClick={() => {
                const source = 'https://github.com/getsentry/skills/tree/main/skills/' + name
                setURL(source)
                update('')
                void read(source)
              }}
            >
              Sentry / {name}
            </button>
          ))}
        </div>
        {busy && <small>…</small>}
        {error && <p className="red">{error}</p>}
        {pending && (
          <div className="stack">
            <strong>
              {pending.name} · {pending.revision}
            </strong>
            <small>
              {pending.source} {pending.requirements}
            </small>
            <p>{pending.description}</p>
            <pre className="panel prose">{pending.body}</pre>
            {existing?.revision === pending.revision && (
              <small>{t('Same version as installed', '与已安装版本相同')}</small>
            )}
            {existing && existing.revision !== pending.revision && (
              <p className="red">
                {t(
                  'Replacing this skill affects every binding. Previous source',
                  '替换会影响所有绑定，原来源',
                )}{' '}
                · {existing.source} · {existing.revision}
              </p>
            )}
            {updating && pending.name !== updating && (
              <p className="red">{t('Skill name changed. Import separately.', '名称已变更，请单独导入。')}</p>
            )}
            <div className="row">
              <button onClick={() => set(undefined)}>{t('Cancel', '取消')}</button>
              <button
                className="primary"
                disabled={
                  (!!updating && pending.name !== updating) ||
                  (existing?.revision === pending.revision && existing.source === pending.source)
                }
                onClick={() => {
                  const item = {
                    ...pending,
                    id: existing?.id ?? crypto.randomUUID(),
                    disabled: existing?.disabled,
                  }
                  save({
                    ...lib,
                    items: existing
                      ? lib.items.map((s) => (s === existing ? item : s))
                      : [...lib.items, item],
                  })
                  set(undefined)
                  setURL('')
                }}
              >
                {existing ? t('Replace everywhere', '替换所有绑定') : t('Install', '安装')}
              </button>
            </div>
          </div>
        )}
        {lib.items.map((s) => (
          <div key={s.id}>
            <div className="skillOptions">
              <strong>{s.name}</strong>
              <small>{s.revision}</small>
              <span className="grow" />
              <button
                onClick={() =>
                  save({
                    ...lib,
                    items: lib.items.map((v) => (v === s ? { ...v, disabled: !s.disabled } : v)),
                  })
                }
              >
                {s.disabled ? t('Enable', '启用') : t('Disable', '停用')}
              </button>
              {s.source !== 'Local' && (
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(s.source)
                      msg('')
                    } catch {
                      msg(s.source)
                    }
                  }}
                >
                  {t('Copy source link', '复制来源链接')}
                </button>
              )}
              <button
                disabled={busy}
                onClick={() => {
                  update(s.name)
                  void read(s.source === 'Local' ? '' : s.source)
                }}
              >
                {t('Check update', '检查更新')}
              </button>
              <button
                onClick={() => {
                  if (confirm(t('Remove skill and bindings?', '移除此技能及其绑定？')))
                    save(removeSkill(lib, s.id))
                }}
              >
                {t('Remove', '移除')}
              </button>
            </div>
            <details>
              <summary>{s.description}</summary>
              <small>
                {s.source} {s.requirements}
              </small>
              <pre className="prose">{s.body}</pre>
            </details>
          </div>
        ))}
      </section>
    </div>
  )
}
