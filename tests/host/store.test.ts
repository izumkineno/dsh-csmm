import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { globalPaths, scopePaths, workspacePaths } from '../../src/host/paths'
import {
  StoreError,
  acquireLock,
  atomicWrite,
  clearStoreLock,
  emptyStore,
  inspectStoreLock,
  loadSecrets,
  loadStore,
  saveStore,
  writeSecretsFile,
  withFileLock,
  withLock,
} from '../../src/host/store'

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-csmm-'))
}

test('paths build the two owned roots', () => {
  const home = path.join('C:', 'dsh-home')
  assert.equal(globalPaths(home).root, path.join(home, 'dsh-csmm'))
  assert.equal(
    workspacePaths('C:\\repo', 'ws-1').root,
    path.join('C:\\repo', '.dsh', 'ws-1'),
  )
  assert.equal(scopePaths('C:\\root').store, path.join('C:\\root', 'store.json'))
})

test('store loads an empty document when missing and increments revision', () => {
  const root = tempRoot()
  const paths = scopePaths(root)
  assert.equal(loadStore(paths).revision, 0)

  const first = saveStore(paths, emptyStore())
  assert.equal(first.revision, 1)
  assert.equal(loadStore(paths).revision, 1)

  const second = saveStore(paths, first, 1)
  assert.equal(second.revision, 2)
  assert.equal(loadStore(paths).revision, 2)
})

test('save rejects a stale expectedRevision', () => {
  const root = tempRoot()
  const paths = scopePaths(root)
  const doc = saveStore(paths, emptyStore())
  assert.throws(
    () => saveStore(paths, doc, 0),
    (error: unknown) => error instanceof StoreError && error.code === 'E_REVISION',
  )
})

test('overwriting creates a backup and keeps at most ten', () => {
  const root = tempRoot()
  const paths = scopePaths(root)
  let doc = saveStore(paths, emptyStore())
  for (let i = 0; i < 12; i += 1) doc = saveStore(paths, doc, doc.revision)
  const backups = fs.readdirSync(paths.backups)
  assert.ok(backups.length <= 10)
  assert.ok(backups.length >= 1)
  const revisions = backups
    .map((name) => JSON.parse(fs.readFileSync(path.join(paths.backups, name), 'utf8')) as { revision: number })
    .map((entry) => entry.revision)
  assert.ok(Math.max(...revisions) < doc.revision)
})

test('lock is exclusive and reusable after release', () => {
  const root = tempRoot()
  const paths = scopePaths(root)
  const release = acquireLock(paths)
  const record = JSON.parse(fs.readFileSync(paths.lock, 'utf8')) as { pid?: number; at?: string }
  assert.equal(record.pid, process.pid)
  assert.ok(Number.isFinite(Date.parse(record.at ?? '')))
  assert.throws(
    () => acquireLock(paths),
    (error: unknown) => error instanceof StoreError && error.code === 'E_LOCKED',
  )
  release()

  const value = withLock(paths, () => 42)
  assert.equal(value, 42)
  assert.equal(fs.existsSync(paths.lock), false)
})

test('stale lock left by a dead process is cleared', async () => {
  const root = tempRoot()
  const lock = path.join(root, 'stale.lock')
  const child = spawn(process.execPath, ['-e', 'process.exit(0)'], { stdio: 'ignore' })
  assert.ok(child.pid)
  await once(child, 'exit')
  fs.writeFileSync(lock, JSON.stringify({ pid: child.pid, at: new Date().toISOString() }))

  assert.equal(withFileLock(lock, () => 'recovered'), 'recovered')
  assert.equal(fs.existsSync(lock), false)
})

test('lock owned by a live process is not cleared', () => {
  const root = tempRoot()
  const lock = path.join(root, 'live.lock')
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))

  assert.throws(
    () => withFileLock(lock, () => 1),
    (error: unknown) => error instanceof StoreError && error.code === 'E_LOCKED',
  )
  assert.equal(fs.existsSync(lock), true)
})

test('stale lock from a reused pid is cleared when it predates this process', () => {
  const root = tempRoot()
  const lock = path.join(root, 'reused.lock')
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, at: '2020-01-01T00:00:00.000Z' }))

  assert.equal(withFileLock(lock, () => 'recovered'), 'recovered')
  assert.equal(fs.existsSync(lock), false)
})

test('inspectStoreLock reports absent and clear returns cleared=false', () => {
  const root = tempRoot()
  const paths = { lock: path.join(root, 'missing.lock') }
  const inspection = inspectStoreLock(paths)
  assert.equal(inspection.status, 'absent')
  assert.equal(inspection.removable, false)
  assert.equal(inspection.fingerprint, '')
  assert.deepEqual(clearStoreLock(paths, ''), { cleared: false })
})

test('inspectStoreLock keeps a live lock and clear refuses it', () => {
  const root = tempRoot()
  const paths = { lock: path.join(root, 'live.lock') }
  fs.writeFileSync(paths.lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
  const inspection = inspectStoreLock(paths)
  assert.equal(inspection.status, 'held')
  assert.equal(inspection.removable, false)
  assert.equal(inspection.pid, process.pid)
  assert.ok(inspection.fingerprint.length > 0)
  assert.throws(
    () => clearStoreLock(paths, inspection.fingerprint),
    (error: unknown) => error instanceof StoreError && error.code === 'E_LOCKED',
  )
  assert.equal(fs.existsSync(paths.lock), true)
})

test('inspectStoreLock detects a dead pid and clear removes it by fingerprint', async () => {
  const root = tempRoot()
  const paths = { lock: path.join(root, 'stale.lock') }
  const child = spawn(process.execPath, ['-e', 'process.exit(0)'], { stdio: 'ignore' })
  assert.ok(child.pid)
  await once(child, 'exit')
  fs.writeFileSync(paths.lock, JSON.stringify({ pid: child.pid, at: new Date().toISOString() }))
  const inspection = inspectStoreLock(paths)
  assert.equal(inspection.status, 'stale')
  assert.equal(inspection.removable, true)
  assert.deepEqual(clearStoreLock(paths, inspection.fingerprint), { cleared: true })
  assert.equal(fs.existsSync(paths.lock), false)
})

test('corrupt young locks are not clearable, corrupt old locks are', () => {
  const root = tempRoot()
  const young = { lock: path.join(root, 'young.lock') }
  fs.writeFileSync(young.lock, 'not-json')
  const youngInspection = inspectStoreLock(young)
  assert.equal(youngInspection.status, 'corrupt')
  assert.equal(youngInspection.removable, false)
  assert.throws(
    () => clearStoreLock(young, youngInspection.fingerprint),
    (error: unknown) => error instanceof StoreError && error.code === 'E_LOCKED',
  )

  const old = { lock: path.join(root, 'old.lock') }
  fs.writeFileSync(old.lock, JSON.stringify({ pid: 'not-a-pid', at: new Date().toISOString() }))
  const past = new Date(Date.now() - 60_000)
  fs.utimesSync(old.lock, past, past)
  const oldInspection = inspectStoreLock(old)
  assert.equal(oldInspection.status, 'corrupt')
  assert.equal(oldInspection.removable, true)
  assert.deepEqual(clearStoreLock(old, oldInspection.fingerprint), { cleared: true })
  assert.equal(fs.existsSync(old.lock), false)
})

test('clearStoreLock refuses when the fingerprint changed', () => {
  const root = tempRoot()
  const paths = { lock: path.join(root, 'changed.lock') }
  fs.writeFileSync(paths.lock, 'not-json')
  const past = new Date(Date.now() - 60_000)
  fs.utimesSync(paths.lock, past, past)
  const inspection = inspectStoreLock(paths)
  assert.equal(inspection.removable, true)
  fs.appendFileSync(paths.lock, 'more')
  assert.throws(
    () => clearStoreLock(paths, inspection.fingerprint),
    (error: unknown) => error instanceof StoreError && error.code === 'E_LOCKED',
  )
  assert.equal(fs.existsSync(paths.lock), true)
})

test('a non-regular lock path is held and never cleared', () => {
  const root = tempRoot()
  const paths = { lock: path.join(root, 'lock-dir') }
  fs.mkdirSync(paths.lock)
  const inspection = inspectStoreLock(paths)
  assert.equal(inspection.status, 'held')
  assert.equal(inspection.removable, false)
  assert.throws(
    () => clearStoreLock(paths, inspection.fingerprint),
    (error: unknown) => error instanceof StoreError && error.code === 'E_LOCKED',
  )
  assert.equal(fs.statSync(paths.lock).isDirectory(), true)
})

test('withFileLock serializes async work and releases the lock', async () => {
  const root = tempRoot()
  const lock = path.join(root, 'nested', 'skill-source.lock')
  const first = withFileLock(lock, async () => {
    assert.equal(fs.existsSync(lock), true)
    await new Promise((resolve) => setTimeout(resolve, 25))
    return 7
  })
  await assert.rejects(
    async () => withFileLock(lock, async () => 8),
    (error: unknown) => error instanceof StoreError && error.code === 'E_LOCKED',
  )
  assert.equal(await first, 7)
  assert.equal(fs.existsSync(lock), false)
  assert.equal(withLock(scopePaths(root), () => 42), 42)
})

test('secrets are stored separately and normalize missing data', () => {
  const root = tempRoot()
  const paths = scopePaths(root)
  assert.deepEqual(loadSecrets(paths), { schemaVersion: 1, servers: {} })

  writeSecretsFile(paths.secrets, { schemaVersion: 1, servers: { s: { env: { A: '1' }, headers: {} } } })
  const loaded = loadSecrets(paths)
  assert.equal(loaded.servers.s.env.A, '1')
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(paths.secrets).mode & 0o777, 0o600)
  }
})

test('internal dsh-csmm prompt items are normalized out', () => {
  const root = tempRoot()
  const paths = scopePaths(root)
  const doc = emptyStore()
  doc.groups.push({
    id: 'g1',
    name: 'g',
    scope: { kind: 'global' },
    enabled: true,
    items: [
      { kind: 'section', name: 'harness:identity' },
      { kind: 'section', name: 'dsh-csmm:prompts' },
    ],
  })
  doc.disabledPrompts = ['dsh-csmm:prompts', 'tool:grep']
  fs.writeFileSync(paths.store, JSON.stringify(doc))

  const loaded = loadStore(paths)
  assert.deepEqual(
    loaded.groups[0].items.map((item) => item.name),
    ['harness:identity'],
  )
  assert.deepEqual(loaded.disabledPrompts, ['tool:grep'])
})

test('atomicWrite keeps the old file and removes the temp file when rename fails', (t) => {
  const root = tempRoot()
  const file = path.join(root, 'store.json')
  fs.writeFileSync(file, 'old')

  t.mock.method(fs, 'renameSync', () => {
    throw Object.assign(new Error('EPERM: rename blocked'), { code: 'EPERM' })
  })

  assert.throws(() => atomicWrite(file, 'new'), /EPERM: rename blocked/)
  assert.equal(fs.readFileSync(file, 'utf8'), 'old')
  assert.deepEqual(fs.readdirSync(root), ['store.json'])
})

test('atomicWrite never creates a half-written destination when rename fails', (t) => {
  const root = tempRoot()
  const file = path.join(root, 'store.json')

  t.mock.method(fs, 'renameSync', () => {
    throw new Error('EIO: rename failed')
  })

  assert.throws(() => atomicWrite(file, 'payload'), /EIO: rename failed/)
  assert.equal(fs.existsSync(file), false)
  assert.deepEqual(fs.readdirSync(root), [])
})

test('atomicWrite survives a colliding temp name without losing the old file', (t) => {
  const root = tempRoot()
  const file = path.join(root, 'store.json')
  fs.writeFileSync(file, 'old')

  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-01-01T00:00:00.000Z') })
  const colliding = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(colliding, 'another writer')

  assert.throws(
    () => atomicWrite(file, 'new'),
    (error: unknown) => (error as NodeJS.ErrnoException).code === 'EEXIST',
  )
  assert.equal(fs.readFileSync(file, 'utf8'), 'old')
  assert.deepEqual(
    fs.readdirSync(root).filter((name) => name.endsWith('.tmp')),
    [],
  )
})
