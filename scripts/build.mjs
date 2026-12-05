import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const dist = join(root, 'dist')
const metaDir = join(root, '.omd', 'build')

await mkdir(dist, { recursive: true })
await mkdir(metaDir, { recursive: true })

const host = await build({
  entryPoints: [join(root, 'src/host/index.ts')],
  outfile: join(dist, 'index.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  minify: true,
  keepNames: true,
  metafile: true,
  logLevel: 'info',
})

await writeFile(join(metaDir, 'meta.host.json'), JSON.stringify(host.metafile ?? {}, null, 2))

const client = await build({
  entryPoints: [join(root, 'src/client/index.tsx')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  loader: { '.css': 'text' },
  external: ['react', 'react/jsx-runtime', 'react-dom'],
  minify: true,
  keepNames: true,
  metafile: true,
  logLevel: 'info',
})

await writeFile(join(metaDir, 'meta.client.json'), JSON.stringify(client.metafile ?? {}, null, 2))

// The plugin slot bridge must bundle the current UI surface, never the removed MVVM UI.
const clientInputs = Object.keys(client.metafile?.inputs ?? {}).map((path) =>
  path.replaceAll('\\', '/'),
)
const requiredInputs = ['src/UI/app/NextApp.tsx', 'src/UI/app/PanelRoot.tsx']
const missingInputs = requiredInputs.filter(
  (required) => !clientInputs.some((input) => input.endsWith(required)),
)
if (missingInputs.length) {
  throw new Error(`client bundle missing UI input: ${missingInputs.join(', ')}`)
}
const legacyMarkers = [
  'src/UI/viewmodel/',
  'src/UI/model/',
  'src/UI/contracts.ts',
  'src/UI/view/App.tsx',
  'src/UI/view/components/',
]
const legacyInputs = clientInputs.filter((input) => {
  const index = input.indexOf('src/')
  const relative = index >= 0 ? input.slice(index) : input
  return legacyMarkers.some((marker) => relative.startsWith(marker))
})
if (legacyInputs.length) {
  throw new Error(`client bundle still includes legacy UI: ${legacyInputs.join(', ')}`)
}

const output = client.outputFiles?.[0]
if (!output) throw new Error('esbuild produced no client output')

const body = output.text.trimEnd()
const wrapped = `(function () {
  var host = typeof window !== "undefined" ? window : globalThis;
  if (!host.__ModuleLoader__) {
    throw new Error("dsh-csmm: window.__ModuleLoader__ is missing");
  }
  host.__ModuleLoader__.load({
    id: "dsh-csmm",
    factory: function (require) {
      var module = { exports: {} };
      var exports = module.exports;
${body}
      return module.exports;
    }
  });
})();
`

await writeFile(join(dist, 'client.js'), wrapped)

const hostBytes = Object.values(host.metafile?.outputs ?? {}).reduce(
  (sum, out) => sum + out.bytes,
  0,
)
console.log(
  `built dist/index.js (${hostBytes} B) and dist/client.js (${Buffer.byteLength(wrapped, 'utf8')} B)`,
)
