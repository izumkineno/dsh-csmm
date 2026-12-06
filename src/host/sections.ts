/** 提示词段文件的解析、校验与扫描。 */

import fs from 'node:fs'
import path from 'node:path'
import type { SectionRecord } from '../shared/types'
import { tokenEstimate } from '../shared/resolve'
import { globalPaths } from './paths'

/**
 * 加载本插件拥有的提示词片段。`<DSH_HOME>/dsh-csmm/sections` 下每个 Markdown
 * 文件变成一个 `section` 记录；文件相对路径（去掉 `.md`）就是段名。本模块
 * 不写入任何内容 —— 该目录是用户自有的输入面。
 */
export function loadSections(home: string): SectionRecord[] {
  const root = path.join(globalPaths(home).root, 'sections')
  try {
    fs.readdirSync(root, { withFileTypes: true })
  } catch {
    return []
  }

  const records: SectionRecord[] = []
  const walk = (dir: string, prefix: string): void => {
    let children: fs.Dirent[]
    try {
      children = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const child of children) {
      if (child.name.startsWith('.')) continue
      const full = path.join(dir, child.name)
      const name = prefix ? `${prefix}/${child.name}` : child.name
      if (child.isDirectory()) {
        walk(full, name)
        continue
      }
      if (!child.name.toLowerCase().endsWith('.md')) continue
      const sectionName = name.slice(0, -3)
      if (!sectionName) continue
      let text = ''
      try {
        text = fs.readFileSync(full, 'utf8').trim()
      } catch {
        continue
      }
      if (!text) continue
      records.push({
        name: sectionName,
        source: 'csmm',
        tokens: tokenEstimate(text),
        kind: 'section',
        text,
      })
    }
  }
  walk(root, '')
  return records.sort((a, b) => a.name.localeCompare(b.name))
}
