/** 用 TypeScript 编译器生成 docs/ai/symbols.json。 */

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import ts from 'typescript'

const root = process.cwd()
const srcDir = resolve(root, 'src')
const outPath = resolve(root, 'docs/ai/symbols.json')
const check = process.argv.includes('--check')
const sourcePattern = /\.(ts|tsx)$/

async function collectFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = resolve(dir, entry.name)
    if (entry.isDirectory()) files.push(...(await collectFiles(path)))
    else if (sourcePattern.test(entry.name)) files.push(path)
  }
  return files
}

function hasModifier(node, kind) {
  return Boolean(node.modifiers?.some((modifier) => modifier.kind === kind))
}

function isExported(node) {
  return hasModifier(node, ts.SyntaxKind.ExportKeyword)
}

function isDefault(node) {
  return hasModifier(node, ts.SyntaxKind.DefaultKeyword)
}

function toPosix(path) {
  return path.split('\\').join('/')
}

function bindingNames(name, names = []) {
  if (ts.isIdentifier(name)) names.push(name.text)
  else if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    for (const element of name.elements) {
      if (ts.isBindingElement(element)) bindingNames(element.name, names)
    }
  }
  return names
}

const symbols = new Map()
const skipped = []

function addSymbol(symbol, kind, file, line, defaultExport = false) {
  const key = `${file}|${symbol}|${kind}`
  if (!symbols.has(key))
    symbols.set(key, {
      symbol,
      kind,
      file,
      line,
      exported: true,
      ...(defaultExport ? { default: true } : {}),
    })
}

for (const file of await collectFiles(srcDir)) {
  const text = await readFile(file, 'utf8')
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const rel = toPosix(relative(root, file))
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1

  for (const node of source.statements) {
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isClassDeclaration(node) ||
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isEnumDeclaration(node)
    ) {
      if (!isExported(node)) continue
      const name = node.name?.text
      if (!name) {
        skipped.push(`${rel}:${lineOf(node)} anonymous ${ts.SyntaxKind[node.kind]}`)
        continue
      }
      const kind = ts.isFunctionDeclaration(node)
        ? 'function'
        : ts.isClassDeclaration(node)
          ? 'class'
          : ts.isInterfaceDeclaration(node)
            ? 'interface'
            : ts.isTypeAliasDeclaration(node)
              ? 'type'
              : 'enum'
      addSymbol(name, kind, rel, lineOf(node), isDefault(node))
      continue
    }

    if (ts.isVariableStatement(node)) {
      if (!isExported(node)) continue
      const kind =
        node.declarationList.flags & ts.NodeFlags.Const
          ? 'const'
          : node.declarationList.flags & ts.NodeFlags.Let
            ? 'let'
            : 'var'
      for (const declaration of node.declarationList.declarations) {
        for (const name of bindingNames(declaration.name))
          addSymbol(name, kind, rel, lineOf(declaration), isDefault(node))
      }
      continue
    }

    if (ts.isExportDeclaration(node)) {
      const line = lineOf(node)
      if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        const kind = node.isTypeOnly ? 'type-re-export' : 're-export'
        for (const element of node.exportClause.elements)
          addSymbol(element.name.text, kind, rel, line, false)
      } else if (node.exportClause && ts.isNamespaceExport(node.exportClause)) {
        addSymbol(node.exportClause.name.text, 'namespace-re-export', rel, line, false)
      } else {
        skipped.push(`${rel}:${line} export *`)
      }
      continue
    }

    if (ts.isExportAssignment(node)) {
      if (ts.isIdentifier(node.expression))
        addSymbol(node.expression.text, 'default', rel, lineOf(node), true)
      else skipped.push(`${rel}:${lineOf(node)} anonymous default expression`)
      continue
    }

    if (ts.isModuleDeclaration(node) && isExported(node) && ts.isIdentifier(node.name)) {
      addSymbol(node.name.text, 'namespace', rel, lineOf(node), isDefault(node))
    }
  }
}

const sorted = [...symbols.values()].sort(
  (a, b) =>
    a.file.localeCompare(b.file) ||
    a.line - b.line ||
    a.symbol.localeCompare(b.symbol) ||
    a.kind.localeCompare(b.kind),
)
const document = { version: 1, generatedBy: 'scripts/gen-ai-symbols.mjs', symbols: sorted }
const output = `${JSON.stringify(document, null, 2)}\n`

if (skipped.length > 0) {
  for (const item of skipped) console.warn(`[ai-symbols] WARN: skipped ${item}`)
}

if (check) {
  let current = ''
  try {
    current = await readFile(outPath, 'utf8')
  } catch {
    console.error('[ai-symbols] FAIL: docs/ai/symbols.json is missing; run npm run symbols:gen')
    process.exit(1)
  }
  if (current !== output) {
    console.error('[ai-symbols] FAIL: docs/ai/symbols.json is stale; run npm run symbols:gen')
    process.exit(1)
  }
  console.log(`[ai-symbols] OK: ${sorted.length} symbol(s), up to date`)
} else {
  await mkdir(dirname(outPath), { recursive: true })
  await writeFile(outPath, output)
  console.log(
    `[ai-symbols] OK: ${sorted.length} symbol(s) from ${await collectFiles(srcDir).then((files) => files.length)} file(s)`,
  )
}
