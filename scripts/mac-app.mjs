import { execFileSync } from 'node:child_process'
import { mkdirSync, copyFileSync, cpSync, writeFileSync, readFileSync, utimesSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'

if (process.platform === 'darwin') {
  const electron = createRequire(import.meta.url)('electron')
  const bundle = resolve('dist/native/Meshcode.app')
  const resources = join(bundle, 'Contents/Resources')
  const app = join(resources, 'app')
  const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'] })
  mkdirSync(dirname(bundle), { recursive: true })
  // Keep Electron's installation pristine. Finder and minimized windows use the bundle icon.
  run('/usr/bin/ditto', resolve(dirname(electron), '../..'), bundle)
  copyFileSync('assets/Meshcode.icns', join(resources, 'Meshcode.icns'))
  const plist = join(bundle, 'Contents/Info.plist')
  for (const [key, value] of Object.entries({
    CFBundleIdentifier: 'app.meshcode.desktop.dev',
    CFBundleIconFile: 'Meshcode.icns',
    CFBundleDisplayName: 'Meshcode',
    CFBundleName: 'Meshcode',
  }))
    run('/usr/bin/plutil', '-replace', key, '-string', value, plist)

  // Include the built app so the bundle also works when launched directly from Finder.
  const { name, productName, main, version } = JSON.parse(readFileSync('package.json', 'utf8'))
  mkdirSync(join(app, 'assets'), { recursive: true })
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name, productName, main, version }))
  copyFileSync('assets/dock-icon.png', join(app, 'assets/dock-icon.png'))
  for (const part of ['main', 'assets', 'index.html']) {
    cpSync(join('dist', part), join(app, 'dist', part), { recursive: true })
  }
  run('/usr/bin/codesign', '--force', '--deep', '--sign', '-', bundle)
  // ditto preserves Electron's old modification date. Invalidate the per-bundle icon cache.
  const now = new Date()
  utimesSync(bundle, now, now)
}
