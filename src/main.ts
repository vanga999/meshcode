import { parsePlan, planning } from './agent'
import { analyzer } from './analyzer'
import { localSkill, githubSkill } from './skill-import'
import { app, BrowserWindow, dialog, ipcMain, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { join, basename } from 'node:path'
import { homedir } from 'node:os'
import { readFile, writeFile, rename, readdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { root, history, compare, search, excerpts, manifests } from './git'
import { requests, type Repo, type Space, type Report, type Config } from './shared'
import { run, validate } from './reviewer'

const icon = join(app.getAppPath(), 'assets', 'dock-icon.png')
const entry = pathToFileURL(join(__dirname, '../index.html')).href
const data = join(app.getPath('userData'), 'workspace.json')
let state: { spaces: Space[]; reports: Report[]; config: Config; secret?: string } = {
  spaces: [],
  reports: [],
  config: { kind: 'Codex', address: join(homedir(), '.local/bin/codex'), model: '', hasKey: false },
}
const candidates = new Map<string, Repo>()
let saving = Promise.resolve()
function persist() {
  const json = JSON.stringify(state)
  saving = saving
    .catch(() => {})
    .then(async () => {
      await writeFile(data + '.tmp', json, { mode: 0o600 })
      await rename(data + '.tmp', data)
    })
  return saving
}
let running: AbortController | undefined
const handlers = new Map<string, (arg: any) => unknown>()
function handle<K extends keyof typeof requests>(
  k: K,
  fn: (input: ReturnType<(typeof requests)[K]['parse']>) => unknown,
) {
  handlers.set(k, fn)
}
const repo = (id: string) => {
  const found = state.spaces.flatMap((s) => s.repos).find((r) => r.id === id)
  if (!found) throw Error('Unknown repository')
  return found.dir
}
handle('importSkill', async (url) => {
  if (url) return githubSkill(url)
  const { filePaths } = await dialog.showOpenDialog({
    title: 'Select Skill folder',
    properties: ['openDirectory'],
  })
  return filePaths.length ? localSkill(join(filePaths[0], 'SKILL.md')) : null
})
handle('list', () => state.spaces)
handle('choose', async (group) => {
  const { filePaths } = await dialog.showOpenDialog({
    properties: group ? ['openDirectory', 'multiSelections'] : ['openDirectory'],
  })
  const folders = new Set<string>()
  for (const dir of filePaths) {
    try {
      folders.add(await root(dir))
      continue
    } catch {
      if (!group) throw Error('Select a Git repository root')
    }
    for (const f of await readdir(dir, { withFileTypes: true })) {
      if (!f.isDirectory() || ['.git', 'node_modules', 'target', 'dist', 'build', 'vendor'].includes(f.name))
        continue
      const child = join(dir, f.name)
      if (!(await readdir(child).catch(() => [] as string[])).includes('.git')) continue
      try {
        folders.add(await root(child))
      } catch {
        continue
      }
    }
  }
  if (filePaths.length && !folders.size) throw Error('No Git repositories found')
  candidates.clear()
  for (const dir of folders) {
    const r = state.spaces.flatMap((s) => s.repos).find((r) => r.dir === dir) ?? {
      dir,
      id: randomUUID(),
      name: basename(dir),
    }
    candidates.set(r.id, r)
  }
  return [...candidates.values()]
})
handle('add', async ({ name, ids }) => {
  const repos = [...new Set(ids)].map((id) => {
    const r = candidates.get(id)
    if (!r) throw Error('Select folders again')
    return r
  })
  state.spaces.push({ id: randomUUID(), name: name.trim() || repos[0].name, repos })
  await persist()
  return state.spaces
})
handle('remove', async (id) => {
  state.spaces = state.spaces.filter((s) => s.id !== id)
  await persist()
  return state.spaces
})
handle('history', ({ id, branch, limit }) => history(repo(id), branch, limit))
handle('files', (q) => compare(repo(q.id), q))
handle('patch', (q) => compare(repo(q.id), q))
const scan = analyzer(join(__dirname, 'analyzer'))
handle('imports', (q) => scan(repo(q.id), q.ref, q.refresh))
handle('manifests', (q) => manifests(repo(q.id), q.ref, q.refresh))
handle('search', (q) => search(repo(q.id), q.ref, q.term))
handle('excerpts', (q) => excerpts(repo(q.id), q.ref, q.term))
handle('settings', () => state.config)
handle('save', async ({ key, ...c }) => {
  validate({ ...c, hasKey: false })
  let secret = state.config.address === c.address && c.kind === 'API' ? state.secret : undefined
  if (key !== undefined) {
    if (
      key &&
      (!safeStorage.isEncryptionAvailable() ||
        (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text'))
    )
      throw Error('Secure key storage unavailable')
    secret = key ? safeStorage.encryptString(key).toString('base64') : undefined
  }
  state.secret = secret
  state.config = { ...c, hasKey: !!secret }
  await persist()
  return state.config
})
async function execute(prompt: string, name?: string) {
  if (running) throw Error('Reviewer busy')
  const active = (running = new AbortController())
  const timer = setTimeout(() => active.abort(), 180000)
  const config = state.config
  try {
    const key = state.secret ? safeStorage.decryptString(Buffer.from(state.secret, 'base64')) : ''
    const body = await run(config, key, prompt, active.signal)
    active.signal.throwIfAborted()
    if (!name) return body
    const report = {
      id: randomUUID(),
      date: new Date().toISOString(),
      name,
      source: prompt,
      body,
      reviewer: [config.kind, config.model].filter(Boolean).join(' · '),
    }
    state.reports.unshift(report)
    await persist()
    return report
  } finally {
    clearTimeout(timer)
    running = undefined
  }
}
handle('probe', async () => {
  await execute('Connection test. Respond only with OK.')
  return 'OK'
})
handle('plan', async (prompt) => {
  const result = await execute(prompt + planning)
  if (typeof result !== 'string') throw Error('Invalid planner response')
  return parsePlan(result)
})
handle('review', ({ name, prompt }) => execute(prompt, name || 'Review'))
handle('cancel', () => running?.abort())
handle('reports', () => state.reports)
handle('deleteReport', async (id) => {
  state.reports = state.reports.filter((r) => r.id !== id)
  await persist()
})
handle('exportReport', async (id) => {
  const r = state.reports.find((r) => r.id === id)
  if (!r) return
  const { filePath } = await dialog.showSaveDialog({
    defaultPath: 'meshcode-' + r.id.slice(0, 8) + '.md',
    filters: [{ name: 'Markdown', extensions: ['md'] }],
  })
  if (filePath)
    await writeFile(
      filePath,
      ['# ' + r.name, r.date + ' · ' + r.reviewer, r.body, '## Review input', r.source].join('\n\n'),
      { mode: 0o600 },
    )
})
let quitting = false
app.on('before-quit', () => {
  quitting = true
  running?.abort()
})

function open() {
  const win = new BrowserWindow({
    icon,
    width: 1400,
    height: 910,
    minWidth: 980,
    minHeight: 640,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  if (process.platform === 'darwin') {
    win.on('close', (event) => {
      if (quitting) return
      event.preventDefault()
      win.hide()
    })
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.loadURL(entry)
}
app
  .whenReady()
  .then(async () => {
    app.dock?.setIcon(icon)
    try {
      state = JSON.parse(await readFile(data, 'utf8'))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
    ipcMain.handle('mesh', (event, k: keyof typeof requests, input: unknown) => {
      if (
        !handlers.has(k) ||
        event.senderFrame !== event.sender.mainFrame ||
        event.senderFrame?.url !== entry
      )
        throw Error('Invalid request')
      return handlers.get(k)!(requests[k].parse(input))
    })
    open()
    app.on('activate', () => {
      const [win] = BrowserWindow.getAllWindows()
      if (!win) return open()
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    })
  })
  .catch((e) => {
    dialog.showErrorBox('Meshcode', String(e))
    app.quit()
  })
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
