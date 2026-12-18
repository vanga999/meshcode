import { build } from 'esbuild'
import { cpSync } from 'node:fs'
const out = 'dist/main/analyzer'
await build({
  entryPoints: ['scripts/analysis-worker.mjs'],
  outfile: out + '/worker.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  external: ['typescript', 'enhanced-resolve/lib/createInnerCallback'],
  banner: {
    js: "import { createRequire as meshRequire } from 'node:module'; const require = meshRequire(import.meta.url);",
  },
})
// dependency-cruiser dynamically loads its TypeScript transpiler.
for (const file of ['package.json', 'lib/typescript.js', 'LICENSE.txt']) {
  const dest = out + '/node_modules/typescript/' + file
  cpSync('node_modules/typescript/' + file, dest)
}
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
const fromCruiser = createRequire(import.meta.resolve('dependency-cruiser'))
cpSync(dirname(fromCruiser.resolve('acorn/package.json')), out + '/node_modules/acorn', { recursive: true })
cpSync('node_modules/dependency-cruiser/src/report/json.mjs', out + '/json.mjs')
cpSync('node_modules/dependency-cruiser/LICENSE', out + '/dependency-cruiser.LICENSE')
