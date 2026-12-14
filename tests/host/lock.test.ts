import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { scopePaths } from '../../src/host/paths'
import { StoreError, acquireLock, inspectStoreLock, withFileLock } from '../../src/host/store'

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-lock-'))
}

function isLocked(error: unknown): boolean {
  return error instanceof StoreError && error.code === 'E_LOCKED'
}

/** 把锁文件的 mtime 推到过去，模拟崩溃后留下的旧锁。 */
function ageLock(file: string, ageMs: number): void {
  const past = new Date(Date.now() - ageMs)
  fs.utimesSync(file, past, past)
}

test('a failed lock content write removes the lock it just created', (t) => {
  const paths = scopePaths(tempRoot())
  const enospc = Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })
  const write = t.mock.method(fs, 'writeFileSync', () => {
    throw enospc
  })

  try {
    assert.throws(
      () => acquireLock(paths),
      (error: unknown) => error === enospc,
      'the original write error must surface',
    )
    // 0 字节锁会让后续每个写入都卡在 E_LOCKED；写失败必须删掉自己刚建的锁。
    assert.equal(fs.existsSync(paths.lock), false)
  } finally {
    write.mock.restore()
  }

  const release = acquireLock(paths)
  assert.equal(fs.existsSync(paths.lock), true)
  release()
  assert.equal(fs.existsSync(paths.lock), false)
})

test('a corrupt lock younger than 30 seconds is kept by the write path', () => {
  const paths = scopePaths(tempRoot())
  fs.writeFileSync(paths.lock, 'not-json')

  const inspection = inspectStoreLock(paths)
  assert.equal(inspection.status, 'corrupt')
  assert.equal(inspection.removable, false)

  assert.throws(() => acquireLock(paths), isLocked)
  // 保护窗内的锁可能是另一个进程正在写入的半截内容，写路径不能删。
  assert.equal(fs.readFileSync(paths.lock, 'utf8'), 'not-json')
})

test('a corrupt lock older than 30 seconds is cleared by the write path', () => {
  const paths = scopePaths(tempRoot())
  fs.writeFileSync(paths.lock, 'not-json')
  ageLock(paths.lock, 60_000)

  const inspection = inspectStoreLock(paths)
  assert.equal(inspection.status, 'corrupt')
  assert.equal(inspection.removable, true)

  assert.equal(withFileLock(paths.lock, () => 'recovered'), 'recovered')
  assert.equal(fs.existsSync(paths.lock), false)
})

test('an old lock with an invalid pid is cleared by the write path', () => {
  const paths = scopePaths(tempRoot())
  fs.writeFileSync(paths.lock, JSON.stringify({ pid: 'not-a-pid', at: new Date().toISOString() }))
  ageLock(paths.lock, 60_000)

  const inspection = inspectStoreLock(paths)
  assert.equal(inspection.status, 'corrupt')
  assert.equal(inspection.removable, true)

  assert.equal(withFileLock(paths.lock, () => 'recovered'), 'recovered')
  assert.equal(fs.existsSync(paths.lock), false)
})

test('concurrent acquisition retries a bounded number of times and keeps the held lock', (t) => {
  const paths = scopePaths(tempRoot())
  const release = acquireLock(paths)

  const realOpenSync = fs.openSync.bind(fs)
  let opens = 0
  const open = t.mock.method(fs, 'openSync', (...args: Parameters<typeof fs.openSync>) => {
    opens += 1
    return realOpenSync(...args)
  })

  try {
    const startedAt = Date.now()
    assert.throws(() => acquireLock(paths), isLocked)
    const elapsed = Date.now() - startedAt
    // 3 次尝试；退避 20ms + 40ms，总等待必须远小于 1 秒。
    assert.equal(opens, 3)
    assert.ok(elapsed < 1000, `acquisition waited ${elapsed}ms`)
  } finally {
    open.mock.restore()
  }

  // 持有者仍是本进程，且锁文件没有被失败方误删。
  assert.equal(fs.existsSync(paths.lock), true)
  release()
  assert.equal(withFileLock(paths.lock, () => 'after-release'), 'after-release')
  assert.equal(fs.existsSync(paths.lock), false)
})
