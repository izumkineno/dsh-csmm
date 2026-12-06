/** 校验 AI 索引链接、必填文件与组件标题。 */

import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const root = process.cwd()
const indexPath = resolve(root, 'docs/ai/INDEX.md')
const componentsDir = resolve(root, 'docs/ai/components')
const componentsReadme = resolve(componentsDir, 'README.md')
const exceptionsPath = resolve(root, 'docs/ai/exceptions.json')
const symbolsPath = resolve(root, 'docs/ai/symbols.json')
const agentsPath = resolve(root, 'AGENTS.md')
const requireLinks = process.argv.includes('--require-links')

const errors = []
const required = [
  [agentsPath, 'AGENTS.md'],
  [indexPath, 'docs/ai/INDEX.md'],
  [componentsReadme, 'docs/ai/components/README.md'],
  [exceptionsPath, 'docs/ai/exceptions.json'],
  [symbolsPath, 'docs/ai/symbols.json'],
]

for (const [path, label] of required) {
  if (!existsSync(path)) errors.push(`missing required file: ${label}`)
}

if (errors.length > 0) {
  for (const error of errors) console.error(`[ai-index] FAIL: ${error}`)
  process.exit(1)
}

const text = await readFile(indexPath, 'utf8')
const agents = await readFile(agentsPath, 'utf8')
if (!agents.includes('docs/ai/INDEX.md')) {
  errors.push('AGENTS.md does not link docs/ai/INDEX.md')
}

const links = []
const linkPattern = /\]\(([^)\s]+)\)/g
for (const match of text.matchAll(linkPattern)) {
  const target = match[1]
  if (!target || target.startsWith('#')) continue
  if (/^[a-z]+:/i.test(target) || target.startsWith('//')) continue
  const clean = target.split('#')[0]
  if (!clean) continue
  links.push(clean)
  const absolute = resolve(dirname(indexPath), clean)
  if (!existsSync(absolute)) errors.push(`broken link: ${clean}`)
}

let components = 0
if (existsSync(componentsDir)) {
  const files = (await readdir(componentsDir)).filter((name) => name.endsWith('.md'))
  components = files.length
  for (const name of files) {
    const body = await readFile(resolve(componentsDir, name), 'utf8')
    if (!/^#\s+/m.test(body)) errors.push(`component doc has no heading: components/${name}`)
  }
}

try {
  const parsed = JSON.parse(await readFile(exceptionsPath, 'utf8'))
  const list = Array.isArray(parsed) ? parsed : parsed?.exceptions
  if (!Array.isArray(list))
    errors.push('docs/ai/exceptions.json must be an array or { exceptions: [] }')
  else {
    for (const item of list) {
      if (!item || typeof item.path !== 'string' || typeof item.reason !== 'string') {
        errors.push('docs/ai/exceptions.json entry needs path and reason')
      }
    }
  }
} catch (error) {
  errors.push(`docs/ai/exceptions.json is not valid JSON: ${error.message}`)
}

if (requireLinks && links.length === 0) errors.push('index has no local links yet')
if (requireLinks && components === 0) errors.push('components/ has no component doc')

if (errors.length > 0) {
  for (const error of errors) console.error(`[ai-index] FAIL: ${error}`)
  process.exit(1)
}

console.log(`[ai-index] OK: ${links.length} link(s), ${components} component doc(s)`)
