#!/usr/bin/env node

/** 扫描 fixtures，拒绝明文密钥。 */
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'

const target = process.argv[2] || 'tests/fixtures/host-wire'
const rules = [
  { id: 'private-key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { id: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
  { id: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { id: 'openai-key', re: /\bsk-[A-Za-z0-9]{20,}\b/ },
  { id: 'bearer-token', re: /\bBearer\s+[A-Za-z0-9._-]{20,}\b/i },
  { id: 'password-assignment', re: /\b(password|passwd|secret|api[_-]?key|access[_-]?token)\b\s*[:=]\s*["'][^"']{8,}["']/i },
  { id: 'authorization-header', re: /\bAuthorization\b/i },
  { id: 'email-address', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/ },
  { id: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { id: 'long-hex-secret', re: /\b[A-Fa-f0-9]{64}\b/ },
  { id: 'real-repo-path', re: /_dev_skill_mcp|dsh-csmm\/\.omd/ },
  { id: 'home-path', re: /\/home\/|\/Users\// },
]

async function walk(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(full)))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

const files = await walk(target)
const findings = []
for (const file of files) {
  if (/\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|pdf|zip)$/i.test(file)) continue
  const text = await readFile(file, 'utf8')
  for (const rule of rules) {
    const match = text.match(rule.re)
    if (match) {
      findings.push({
        file: relative(process.cwd(), file).replaceAll('\\', '/'),
        rule: rule.id,
        sample: match[0].slice(0, 80),
      })
    }
  }
}

if (findings.length > 0) {
  console.error('[fixtures-secrets] FAILED: ' + findings.length + ' finding(s)')
  for (const finding of findings) {
    console.error(' - ' + finding.file + ' [' + finding.rule + '] ' + finding.sample)
  }
  process.exit(1)
}

console.log('[fixtures-secrets] OK: ' + files.length + ' file(s) scanned under ' + target)
