import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const mac = process.platform === 'darwin'
const executable = mac
  ? resolve('dist/native/Meshcode.app/Contents/MacOS/Electron')
  : createRequire(import.meta.url)('electron')
const child = spawn(executable, mac ? [] : ['.'], { stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal))
child.on('exit', (code) => {
  process.exitCode = code ?? 1
})
