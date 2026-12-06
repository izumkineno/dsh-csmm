import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

const budgets = {
  'dist/index.js': { raw: 300_000, gzip: 100_000 },
  // The official MCP SDK + zod client subgraph lives only in this lazy artifact. The runtime is
  // now probe-only (no OAuth/SSE/tool registration), measured 469_789 / 141_162; the budget keeps
  // roughly 4-6% headroom over that measurement.
  'dist/mcp-runtime.js': { raw: 490_000, gzip: 150_000 },
  'dist/client.js': { raw: 1_600_000, gzip: 500_000 },
}

const META_FILES = ['.omd/build/meta.host.json', '.omd/build/meta.mcp.json']
const CLIENT_ARTIFACT = 'dist/client.js'

let failed = false
const rows = []

// Every artifact this build produces must be registered here: an unregistered output means the
// budget accounting silently skipped a new bundle. The produced set comes from the esbuild
// metafiles (plus the wrapped client bundle), not from a directory scan, so stale untracked
// files in dist/ cannot fail a clean build.
const produced = new Set([CLIENT_ARTIFACT])
for (const metaFile of META_FILES) {
  try {
    const meta = JSON.parse(await readFile(join(root, metaFile), 'utf8'))
    for (const output of Object.keys(meta.outputs ?? {})) {
      produced.add(output.replaceAll('\\', '/'))
    }
  } catch (error) {
    failed = true
    rows.push({ file: metaFile, error: error instanceof Error ? error.message : String(error) })
  }
}

const registered = Object.keys(budgets).sort()
const actual = [...produced].sort()
for (const file of actual) {
  if (!registered.includes(file)) {
    failed = true
    console.error(`[bundle] FAIL ${file}: no budget registered for this build artifact`)
  }
}
for (const file of registered) {
  if (!actual.includes(file)) {
    failed = true
    console.error(`[bundle] FAIL ${file}: registered artifact was not produced by this build`)
  }
}

for (const [file, budget] of Object.entries(budgets)) {
  try {
    const bytes = await readFile(join(root, file))
    const gzip = gzipSync(bytes, { level: 9 })
    const rawOk = bytes.byteLength <= budget.raw
    const gzipOk = gzip.byteLength <= budget.gzip
    if (!rawOk || !gzipOk) failed = true
    rows.push({
      file,
      raw: bytes.byteLength,
      rawBudget: budget.raw,
      gzip: gzip.byteLength,
      gzipBudget: budget.gzip,
      ok: rawOk && gzipOk,
    })
  } catch (error) {
    failed = true
    rows.push({ file, error: error instanceof Error ? error.message : String(error) })
  }
}

for (const row of rows) {
  if ('error' in row) {
    console.error(`[bundle] FAIL ${row.file}: ${row.error}`)
    continue
  }
  console.log(
    `[bundle] ${row.ok ? 'OK' : 'FAIL'} ${row.file}: ${row.raw} B / ${row.rawBudget} B raw, ${row.gzip} B / ${row.gzipBudget} B gzip`,
  )
}

if (failed) process.exit(1)

// The lazy boundary must actually load and expose the factory the host imports.
try {
  const runtime = await import(pathToFileURL(join(root, 'dist/mcp-runtime.js')).href)
  if (typeof runtime.createMcpRuntime !== 'function') {
    throw new Error('dist/mcp-runtime.js does not export createMcpRuntime')
  }
} catch (error) {
  console.error(
    `[bundle] FAIL dist/mcp-runtime.js: ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exit(1)
}
console.log('[bundle] OK dist/mcp-runtime.js: createMcpRuntime is importable')
