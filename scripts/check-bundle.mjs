import { readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

const budgets = {
  'dist/index.js': { raw: 300_000, gzip: 100_000 },
  'dist/client.js': { raw: 1_600_000, gzip: 500_000 },
}

let failed = false
const rows = []

for (const [file, budget] of Object.entries(budgets)) {
  try {
    const bytes = await readFile(file)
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
