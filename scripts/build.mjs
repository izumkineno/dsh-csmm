/** 两阶段 esbuild 构建：MCP 运行时独立 bundle、宿主与客户端产物及 minify。 */

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const dist = join(root, 'dist')
const metaDir = join(root, '.omd', 'build')

await mkdir(dist, { recursive: true })
await mkdir(metaDir, { recursive: true })

// 阶段 1：MCP 客户端子图（官方 SDK + zod）单独打包，使宿主 bundle 保持在
// 体积预算内。宿主以 ./mcp-runtime.js 延迟导入它。
const mcp = await build({
  entryPoints: [join(root, 'src/host/mcp/entry.ts')],
  outfile: join(dist, 'mcp-runtime.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  minify: true,
  keepNames: true,
  metafile: true,
  logLevel: 'info',
  banner: {
    js: "import { createRequire as __csmmCreateRequire } from 'node:module'; const require = __csmmCreateRequire(import.meta.url);",
  },
})

await writeFile(join(metaDir, 'meta.mcp.json'), JSON.stringify(mcp.metafile ?? {}, null, 2))

const mcpInputs = Object.keys(mcp.metafile?.inputs ?? {}).map((path) => path.replaceAll('\\', '/'))
if (!mcpInputs.some((path) => path.includes('node_modules/@modelcontextprotocol/sdk/'))) {
  throw new Error('mcp-runtime bundle does not include @modelcontextprotocol/sdk')
}

// 阶段 2：宿主 bundle。`./mcp/entry` 解析到阶段 1 产物，因此 SDK 永远不会
// 进入 dist/index.js。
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
  plugins: [
    {
      name: 'dsh-csmm-mcp-runtime',
      setup(pluginBuild) {
        pluginBuild.onResolve({ filter: /^\.\/mcp\/entry$/ }, () => ({
          path: './mcp-runtime.js',
          external: true,
        }))
      },
    },
  ],
})

await writeFile(join(metaDir, 'meta.host.json'), JSON.stringify(host.metafile ?? {}, null, 2))

const hostInputs = Object.keys(host.metafile?.inputs ?? {}).map((path) =>
  path.replaceAll('\\', '/'),
)
const leakedSdk = hostInputs.filter((path) =>
  path.includes('node_modules/@modelcontextprotocol/sdk/'),
)
if (leakedSdk.length) {
  throw new Error(`host bundle leaked the MCP SDK: ${leakedSdk.join(', ')}`)
}
const hostOutput = Object.values(host.metafile?.outputs ?? {}).find((output) =>
  output.entryPoint?.replaceAll('\\', '/').endsWith('src/host/index.ts'),
)
if (!hostOutput?.imports?.some((record) => record.path === './mcp-runtime.js' && record.external)) {
  throw new Error('host bundle does not import ./mcp-runtime.js lazily')
}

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

// 插件槽桥接必须打包当前 UI 入口，绝不能打包已删除的 MVVM UI。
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

const mcpBytes = Object.values(mcp.metafile?.outputs ?? {}).reduce((sum, out) => sum + out.bytes, 0)
const hostBytes = Object.values(host.metafile?.outputs ?? {}).reduce(
  (sum, out) => sum + out.bytes,
  0,
)
console.log(
  `built dist/index.js (${hostBytes} B), dist/mcp-runtime.js (${mcpBytes} B) and dist/client.js (${Buffer.byteLength(wrapped, 'utf8')} B)`,
)
