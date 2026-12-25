// After pnpm build, run with pnpm exec electron test/window.mac.cjs.
const { app, BrowserWindow, ipcMain } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { once } = require('node:events')

assert.equal(process.platform, 'darwin')
app.setPath('userData', mkdtempSync(join(tmpdir(), 'meshcode-window-test-')))
app.getAppPath = () => join(__dirname, '..')
const handle = ipcMain.handle.bind(ipcMain)
let request
ipcMain.handle = (name, handler) => {
  if (name === 'mesh') request = handler
  return handle(name, handler)
}
const reply = Promise.withResolvers()
let signal
global.fetch = async (_, options) => {
  const prompt = JSON.parse(options.body).messages.at(-1).content
  if (prompt.includes('Evidence planning phase')) {
    return Response.json({ choices: [{ message: { content: '{"search":["submit"]}' } }] })
  }
  signal = options.signal
  return reply.promise
}
setTimeout(() => app.exit(1), 15000).unref()
app.once('browser-window-created', async (_, win) => {
  try {
    const contents = win.webContents
    await once(contents, 'did-finish-load')
    const call = (name, input) => request({ sender: contents, senderFrame: contents.mainFrame }, name, input)
    await call('save', { kind: 'API', model: 'mock', address: 'http://localhost' })
    assert.deepEqual(await call('plan', 'Find caller'), ['submit'])
    assert.equal(call('reports').length, 0)
    const review = call('review', { name: 'Background test', prompt: 'sample' })
    win.close()
    assert.equal(win.isDestroyed(), false)
    assert.equal(win.isVisible(), false)
    assert.equal(signal.aborted, false)
    reply.resolve(Response.json({ choices: [{ message: { content: 'finished' } }] }))
    assert.equal((await review).body, 'finished')
    assert.equal(call('reports').length, 1)
    app.emit('activate')
    assert.equal(BrowserWindow.getAllWindows().length, 1)
    assert.equal(win.isVisible(), true)
    assert.equal(win.webContents, contents)
    win.close()
    app.once('will-quit', () => {
      assert.ok(win.isDestroyed())
      console.log('PASS: hidden review completed, original window restored, quit destroyed window')
    })
    app.quit()
  } catch (error) {
    console.error(error)
    app.exit(1)
  }
})
require('../dist/main/main.cjs')
