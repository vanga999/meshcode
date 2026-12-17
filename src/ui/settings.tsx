import { useState } from 'react'
import { Sun, Moon, Monitor, UserRound, Settings, ShieldCheck } from 'lucide-react'
import { AvatarPicker, useAvatarPicker } from './avatar-picker'
import { errorText, useText } from './language'
import type { Config, Provider } from '../shared'
export type Profile = { name: string; avatar: string | null; theme: 'light' | 'dark' | 'system'; zh: boolean }
function Avatar({ image }: { image: string | null }) {
  return <span className="profile-avatar">{image ? <img src={image} alt="" /> : <UserRound />}</span>
}
export function Footer({
  profile,
  open,
  fold,
  dark,
  toggle,
}: {
  profile: Profile
  open: () => void
  fold: boolean
  dark: boolean
  toggle: () => void
}) {
  const t = useText(),
    label = t('Personal settings', '个人设置')
  return (
    <div className="sidebar-footer">
      <button className="sidebar-profile" title={profile.name + ' · ' + label} onClick={open}>
        <Avatar image={profile.avatar} />
        {!fold && <span className="ell">{profile.name}</span>}
      </button>
      <button
        className="sidebar-appearance"
        title={dark ? t('Switch to light', '切换至浅色') : t('Switch to dark', '切换至深色')}
        onClick={toggle}
      >
        {dark ? <Sun /> : <Moon />}
      </button>
      {!fold && (
        <button title={label} onClick={open}>
          <Settings />
        </button>
      )}
    </div>
  )
}
export function Personal({
  profile,
  preview,
  close,
}: {
  profile: Profile
  preview: (p: Profile) => void
  close: (p?: Profile) => void
}) {
  const t = useText(),
    picker = useAvatarPicker(profile.avatar)
  return (
    <form
      className="form preferences"
      onSubmit={(e) => {
        e.preventDefault()
        if (profile.name.trim()) close({ ...profile, name: profile.name.trim(), avatar: picker.value() })
      }}
    >
      <h1>{t('Personal settings', '个人设置')}</h1>
      <section className="personal-settings-profile">
        <h3>{t('Personal profile', '个人资料')}</h3>
        <div className="profile-fields">
          <AvatarPicker
            picker={picker}
            fileLabel={t('Profile image', '头像')}
            preview={<Avatar image={picker.avatar} />}
          />
          <label>
            {t('Nickname', '昵称')}
            <input
              required
              maxLength={48}
              value={profile.name}
              onChange={(e) => preview({ ...profile, name: e.target.value })}
            />
          </label>
        </div>
      </section>
      <section className="theme-row">
        <h3>{t('Appearance', '外观')}</h3>
        <div className="segment appearance-options">
          {(
            [
              ['light', Sun, t('Light', '浅色')],
              ['dark', Moon, t('Dark', '深色')],
              ['system', Monitor, t('System', '跟随系统')],
            ] as const
          ).map(([theme, Icon, label]) => (
            <button
              key={theme}
              type="button"
              aria-pressed={profile.theme === theme}
              onClick={() => preview({ ...profile, theme })}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
      </section>
      <section className="theme-row">
        <h3>{t('Language', '语言')}</h3>
        <div className="segment appearance-options">
          {[false, true].map((zh) => (
            <button
              key={String(zh)}
              type="button"
              aria-pressed={profile.zh === zh}
              onClick={() => preview({ ...profile, zh })}
            >
              {zh ? '简体中文' : 'English'}
            </button>
          ))}
        </div>
      </section>
      <div className="actions form-footer">
        <button type="button" className="outline" onClick={() => close()}>
          {t('Cancel', '取消')}
        </button>
        <button className="primary" disabled={picker.pending || !profile.name.trim()}>
          {t('Save', '保存')}
        </button>
      </div>
    </form>
  )
}
export function Reviewer({ config, saved }: { config: Config; saved: (c: Config) => void }) {
  const t = useText()
  const [draft, set] = useState(config),
    [key, setKey] = useState<string>(),
    [status, msg] = useState(''),
    [busy, wait] = useState(false)
  const api = draft.kind === 'API'
  async function save(probe: boolean) {
    wait(true)
    msg('')
    try {
      const c = await window.mesh('save', { ...draft, key: api ? key : undefined })
      saved(c)
      set(c)
      setKey(undefined)
      msg(probe ? await window.mesh('probe') : t('Saved', '已保存'))
    } catch (e) {
      msg(errorText(e))
    } finally {
      wait(false)
    }
  }
  return (
    <div className="preferences stack">
      <h1>{t('Reviewers', '评审员')}</h1>
      <p>
        {t(
          'One active connection. Saving another endpoint clears the previous key. CLI agents may send data to their provider.',
          '使用一个当前连接。保存其他端点会清除原密钥。本地 CLI 也可能将材料发往云端。',
        )}
      </p>
      <div className="segment">
        {(['Codex', 'Claude Code', 'API'] as Provider[]).map((kind) => (
          <button
            key={kind}
            disabled={busy}
            aria-pressed={draft.kind === kind}
            onClick={() => {
              set(
                kind === config.kind
                  ? config
                  : {
                      kind,
                      model: '',
                      address: kind === 'API' ? 'https://api.openai.com/v1' : '',
                      hasKey: false,
                    },
              )
              setKey(undefined)
              msg('')
            }}
          >
            {kind === 'API' ? 'OpenAI Compatible' : kind}
          </button>
        ))}
      </div>
      <label>
        {api ? 'Base URL' : t('CLI absolute path', 'CLI 绝对路径')}
        <input
          disabled={busy}
          value={draft.address}
          onChange={(e) => set({ ...draft, address: e.target.value })}
        />
      </label>
      <label>
        {t('Model', '模型')}
        <input
          disabled={busy}
          placeholder={api ? 'Model ID' : t('Agent default', '默认模型')}
          value={draft.model}
          onChange={(e) => set({ ...draft, model: e.target.value })}
        />
      </label>
      {api && (
        <label>
          API Key
          <input
            type="password"
            disabled={busy}
            placeholder={
              draft.hasKey && draft.address === config.address
                ? t('Saved · leave untouched to keep', '已保存，保持不变以保留')
                : t('Optional for local models', '本地模型可留空')
            }
            value={key ?? ''}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
      )}
      <p className="row">
        <ShieldCheck />
        {t(
          'Connection tests send a short prompt without source code.',
          '连接测试仅发送一条简短提示，不含项目代码。',
        )}
      </p>
      <div className="actions">
        <small>{status}</small>
        {busy ? (
          <button onClick={() => window.mesh('cancel')}>{t('Cancel', '取消')}</button>
        ) : (
          <>
            <button className="outline" onClick={() => save(true)}>
              {t('Save & test', '保存并测试')}
            </button>
            <button className="primary" onClick={() => save(false)}>
              {t('Save', '保存')}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
