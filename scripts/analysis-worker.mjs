import { cruise } from 'dependency-cruiser'
const { output } = await cruise(['.'], { outputType: 'json', doNotFollow: { path: 'node_modules' } })
const { modules } = JSON.parse(output)
const files = new Set(modules.map((m) => m.source))
const edges = []
for (const m of modules) {
  for (const d of m.dependencies) {
    if (!d.couldNotResolve && !d.coreModule && files.has(d.resolved)) {
      edges.push([m.source, d.resolved])
      if (edges.length === 101) break
    }
  }
  if (edges.length === 101) break
}
process.stdout.write(JSON.stringify({ edges, count: files.size }))
