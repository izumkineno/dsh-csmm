/** store/secrets 的 JSON 读写、锁与原子写。 */

import fs from 'node:fs'
import path from 'node:path'
import type {
  SecretsDocument,
  SkillPolicyRecord,
  StoreDocument,
  StoreLockClearResult,
  StoreLockFileStatus,
} from '../shared/types'
import type { ScopePaths } from './paths'
import { AppError } from '../shared/lib/errors'

/** 本进程当前持有的锁文件；用于区分“自己正持有”与“同 PID 的残留锁”。 */
const heldLockFiles = new Set<string>()

export type StoreErrorCode =
  | 'E_SCHEMA'
  | 'E_PARSE'
  | 'E_LOCKED'
  | 'E_REVISION'
  | 'E_APPLY'

export class StoreError extends AppError {
  override readonly code: StoreErrorCode

  constructor(code: StoreErrorCode, message: string) {
    super(code, message)
    this.name = 'StoreError'
    this.code = code
  }
}

export function emptyStore(): StoreDocument {
  return {
    schemaVersion: 1,
    revision: 0,
    workspaces: [],
    activeGroup: {},
    groups: [],
    customs: [],
    skills: [],
    servers: [],
    skillPolicy: [],
    disabledPrompts: [],
  }
}

export function emptySecrets(): SecretsDocument {
  return { schemaVersion: 1, servers: {} }
}

export function loadStore(paths: ScopePaths): StoreDocument {
  let raw: string
  try {
    raw = fs.readFileSync(paths.store, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyStore()
    throw error
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new StoreError('E_PARSE', `cannot parse ${paths.store}`)
  }
  return normalizeStore(parsed, paths.store)
}

export function saveStore(
  paths: ScopePaths,
  document: StoreDocument,
  expectedRevision?: number,
): StoreDocument {
  const current = loadStore(paths)
  if (expectedRevision !== undefined && expectedRevision !== current.revision) {
    throw new StoreError(
      'E_REVISION',
      `revision conflict: expected ${expectedRevision}, current ${current.revision}`,
    )
  }
  const next: StoreDocument = { ...document, schemaVersion: 1, revision: current.revision + 1 }
  if (fs.existsSync(paths.store)) backupStore(paths)
  atomicWrite(paths.store, `${JSON.stringify(next, null, 2)}\n`)
  return next
}

/** 读取一个 secrets 文件；ENOENT 返回空文档，JSON 格式错误抛 E_PARSE。 */
export function readSecretsFile(secretsPath: string): SecretsDocument {
  let raw: string
  try {
    raw = fs.readFileSync(secretsPath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptySecrets()
    throw error
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    // 保留未知顶层键：该 store 属于用户，只能追加。
    return {
      ...parsed,
      schemaVersion: 1,
      servers: (parsed.servers ?? {}) as SecretsDocument['servers'],
    } as SecretsDocument
  } catch {
    throw new StoreError('E_PARSE', `cannot parse ${secretsPath}`)
  }
}

export function loadSecrets(paths: ScopePaths): SecretsDocument {
  return readSecretsFile(paths.secrets)
}

/**
 * 底层原子 secrets 写入（0600）。仅由 src/host/secretsWriter.ts 导入：所有
 * 运行时写入者都走进程级 SecretsWriter，这样并发读-合并-写不会丢键。
 */
export function writeSecretsFile(secretsPath: string, document: SecretsDocument): void {
  atomicWrite(secretsPath, `${JSON.stringify(document, null, 2)}\n`, 0o600)
}

export function backupStore(paths: ScopePaths): void {
  fs.mkdirSync(paths.backups, { recursive: true })
  const revision = loadStore(paths).revision
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const target = path.join(paths.backups, `store-${revision}-${stamp}.json`)
  fs.copyFileSync(paths.store, target)
  pruneBackups(paths.backups, 10)
}

export function withLock<T>(paths: ScopePaths, fn: () => T): T {
  return withFileLock(paths.lock, fn)
}

export function withFileLock<T>(lockFile: string, fn: () => T): T
export function withFileLock<T>(lockFile: string, fn: () => Promise<T>): Promise<T>
export function withFileLock<T>(lockFile: string, fn: () => T | Promise<T>): T | Promise<T> {
  const release = acquireFileLock(lockFile)
  try {
    const value = fn()
    if (value && typeof (value as Promise<T>).then === 'function') {
      return Promise.resolve(value).finally(release)
    }
    release()
    return value
  } catch (error) {
    release()
    throw error
  }
}

export function acquireLock(paths: ScopePaths): () => void {
  return acquireFileLock(paths.lock)
}

const CORRUPT_LOCK_MIN_AGE_MS = 30_000
/** 获取锁最多尝试 3 次；退避 20ms + 40ms，等待总时长始终小于 1 秒。 */
const LOCK_ACQUIRE_ATTEMPTS = 3
const LOCK_RETRY_BASE_MS = 20
const LOCK_RETRY_MAX_TOTAL_MS = 900

function absentLock(path: string, reason: string): StoreLockFileStatus {
  return { status: 'absent', path, mtimeMs: 0, size: 0, fingerprint: '', removable: false, reason }
}

function heldLock(
  path: string,
  stat: fs.Stats | undefined,
  reason: string,
): StoreLockFileStatus {
  return {
    status: 'held',
    path,
    ...(stat
      ? {
          mtimeMs: stat.mtimeMs,
          size: stat.size,
          fingerprint: lockFingerprint(stat),
        }
      : { mtimeMs: 0, size: 0, fingerprint: '' }),
    removable: false,
    reason,
  }
}

function lockFingerprint(stat: fs.Stats): string {
  return stat.mtimeMs + ':' + stat.size + ':' + stat.ino
}

/** 只读检查锁文件；绝不清理。判断不了的一律按 held 保守处理。 */
export function inspectStoreLock(paths: Pick<ScopePaths, 'lock'>): StoreLockFileStatus {
  const file = paths.lock
  let stat: fs.Stats
  try {
    stat = fs.lstatSync(file)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return absentLock(file, '无锁文件')
    return heldLock(file, undefined, '无法读取锁文件状态，保留现有锁')
  }
  if (!stat.isFile()) return heldLock(file, stat, '锁路径不是普通文件，未做清理')
  let raw: string
  try {
    raw = fs.readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return absentLock(file, '无锁文件')
    return heldLock(file, stat, '无法读取锁文件内容，保留现有锁')
  }
  let parsed: { pid?: unknown; at?: unknown }
  try {
    parsed = JSON.parse(raw) as { pid?: unknown; at?: unknown }
  } catch {
    const young = stat.mtimeMs >= Date.now() - CORRUPT_LOCK_MIN_AGE_MS
    return {
      status: 'corrupt',
      path: file,
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      fingerprint: lockFingerprint(stat),
      removable: !young,
      reason: young
        ? '锁文件内容无法解析，但创建不足 30 秒，暂不清理'
        : '锁文件内容无法解析，且已超过 30 秒',
    }
  }
  const createdAt = typeof parsed.at === 'string' && Number.isFinite(Date.parse(parsed.at))
    ? parsed.at
    : undefined
  const pid = typeof parsed.pid === 'number' ? parsed.pid : Number.NaN
  if (!Number.isSafeInteger(pid) || pid <= 0) {
    const young = stat.mtimeMs >= Date.now() - CORRUPT_LOCK_MIN_AGE_MS
    return {
      status: 'corrupt',
      path: file,
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      fingerprint: lockFingerprint(stat),
      removable: !young,
      reason: young
        ? '锁文件缺少合法 pid，但创建不足 30 秒，暂不清理'
        : '锁文件缺少合法 pid，且已超过 30 秒',
    }
  }
  const base = {
    path: file,
    pid,
    ...(createdAt ? { createdAt } : {}),
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    fingerprint: lockFingerprint(stat),
  }
  if (pid === process.pid) {
    return { ...base, status: 'held', removable: false, reason: '锁由当前进程持有' }
  }
  try {
    process.kill(pid, 0)
    return { ...base, status: 'held', removable: false, reason: '锁由存活进程 ' + pid + ' 持有' }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') {
      return { ...base, status: 'held', removable: false, reason: '无法确认进程 ' + pid + ' 是否存活，保留现有锁' }
    }
  }
  return { ...base, status: 'stale', removable: true, reason: '进程 ' + pid + ' 已退出，锁是残留' }
}

/** 清理前重新检查，并用 mtimeMs:size:ino 指纹做 CAS；不安全时抛 E_LOCKED。 */
export function clearStoreLock(
  paths: Pick<ScopePaths, 'lock'>,
  expectedFingerprint: string,
): StoreLockClearResult {
  const inspection = inspectStoreLock(paths)
  if (inspection.status === 'absent') return { cleared: false }
  if (!inspection.removable) {
    throw new StoreError('E_LOCKED', '存储锁仍在使用或无法安全清理：' + inspection.reason)
  }
  if (!expectedFingerprint || expectedFingerprint !== inspection.fingerprint) {
    throw new StoreError('E_LOCKED', '存储锁文件已变化，请刷新后重试')
  }
  try {
    fs.unlinkSync(paths.lock)
    return { cleared: true }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { cleared: false }
    throw new StoreError('E_LOCKED', '无法删除存储锁：' + (error as Error).message)
  }
}

/**
 * 不可解析 / pid 非法的锁是否已过保护窗；与 inspectStoreLock 的 corrupt 判定
 * 共用同一个 30 秒阈值，写路径与只读诊断不能各说各话。
 */
function corruptLockIsRemovable(lockFile: string): boolean {
  let stat: fs.Stats
  try {
    stat = fs.lstatSync(lockFile)
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT'
  }
  if (!stat.isFile()) return false
  return stat.mtimeMs < Date.now() - CORRUPT_LOCK_MIN_AGE_MS
}

function removeLockFile(lockFile: string): boolean {
  try {
    fs.unlinkSync(lockFile)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT'
  }
}

/** 锁文件里的 pid 已被系统回收时，删掉残留锁；无法确认时保守保留。 */
function clearStaleLock(lockFile: string): boolean {
  let raw: string
  try {
    raw = fs.readFileSync(lockFile, 'utf8')
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT'
  }
  let parsed: { pid?: unknown; at?: unknown }
  try {
    parsed = JSON.parse(raw) as { pid?: unknown; at?: unknown }
  } catch {
    // 写失败或崩溃可能留下 0 字节 / 半截锁；只有超过保护窗才清理，
    // 避免删掉另一个进程刚创建、正在写入内容的锁。
    return corruptLockIsRemovable(lockFile) && removeLockFile(lockFile)
  }
  const pid = typeof parsed.pid === 'number' ? parsed.pid : Number.NaN
  if (!Number.isSafeInteger(pid) || pid <= 0) {
    return corruptLockIsRemovable(lockFile) && removeLockFile(lockFile)
  }
  if (pid === process.pid) {
    // 同 PID 可能是本进程正在持锁，也可能是崩溃后 PID 被系统复用留下的残留锁。
    // 本进程登记过的锁直接算持有；未登记时再看锁的创建时间是否早于本进程启动。
    if (heldLockFiles.has(lockFile)) return false
    const createdAt = typeof parsed.at === 'string' ? Date.parse(parsed.at) : Number.NaN
    const processStartedAt = Date.now() - process.uptime() * 1000
    if (!Number.isFinite(createdAt) || createdAt > processStartedAt - 5000) return false
  } else {
    try {
      process.kill(pid, 0)
      return false
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') return false
    }
  }
  return removeLockFile(lockFile)
}

/** 同步退避：锁获取是同步 API，用 Atomics.wait 阻塞当前线程，等待总时长有界。 */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function acquireFileLock(lockFile: string): () => void {
  fs.mkdirSync(path.dirname(lockFile), { recursive: true })
  let fd: number | undefined
  let waitedMs = 0
  for (let attempt = 0; attempt < LOCK_ACQUIRE_ATTEMPTS && fd === undefined; attempt += 1) {
    try {
      fd = fs.openSync(lockFile, 'wx')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      // 先按与只读诊断相同的规则清残留（死进程 / 超过 30 秒的不可解析锁）。
      // 清不掉说明锁仍被持有：短暂退避后重试，次数与总时长都有界，不会无限等锁。
      if (clearStaleLock(lockFile)) continue
      if (attempt === LOCK_ACQUIRE_ATTEMPTS - 1) break
      const delay = Math.min(
        LOCK_RETRY_BASE_MS * 2 ** attempt,
        LOCK_RETRY_MAX_TOTAL_MS - waitedMs,
      )
      if (delay <= 0) break
      sleepSync(delay)
      waitedMs += delay
    }
  }
  if (fd === undefined) throw new StoreError('E_LOCKED', `store is locked: ${lockFile}`)
  try {
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
    fs.closeSync(fd)
  } catch (error) {
    // 锁文件是本次 openSync('wx') 刚创建的；写失败（ENOSPC/EIO）必须删掉自己的锁，
    // 否则会留下 0 字节锁，让后续所有写入都卡在 E_LOCKED。
    try {
      fs.closeSync(fd)
    } catch {
      /* 已关闭 */
    }
    removeLockFile(lockFile)
    throw error
  }
  heldLockFiles.add(lockFile)
  let released = false
  return () => {
    if (released) return
    released = true
    heldLockFiles.delete(lockFile)
    try {
      fs.unlinkSync(lockFile)
    } catch {
      /* 已移除 */
    }
  }
}

export function atomicWrite(file: string, data: string, mode = 0o644): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  let fd: number | undefined
  try {
    fd = fs.openSync(tmp, 'wx', mode)
    fs.writeFileSync(fd, data)
    fs.fsyncSync(fd)
    fs.closeSync(fd)
    fd = undefined
    fs.renameSync(tmp, file)
  } catch (error) {
    if (fd !== undefined) fs.closeSync(fd)
    try {
      fs.unlinkSync(tmp)
    } catch {
      /* 忽略 */
    }
    throw error
  }
}

function pruneBackups(dir: string, keep: number): void {
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.startsWith('store-') && name.endsWith('.json'))
    .map((name) => ({ name, time: fs.statSync(path.join(dir, name)).mtimeMs }))
    .sort((a, b) => b.time - a.time)
  for (const file of files.slice(keep)) {
    fs.unlinkSync(path.join(dir, file.name))
  }
}

function normalizeStore(input: unknown, file: string): StoreDocument {
  if (!input || typeof input !== 'object') {
    throw new StoreError('E_SCHEMA', `${file}: store must be an object`)
  }
  const doc = input as Partial<StoreDocument>
  if (doc.schemaVersion !== 1) {
    throw new StoreError('E_SCHEMA', `${file}: unsupported schemaVersion`)
  }
  return {
    schemaVersion: 1,
    revision: typeof doc.revision === 'number' ? doc.revision : 0,
    workspaces: Array.isArray(doc.workspaces) ? doc.workspaces : [],
    activeGroup: doc.activeGroup && typeof doc.activeGroup === 'object' ? doc.activeGroup : {},
    groups: Array.isArray(doc.groups)
      ? doc.groups.map((group) => ({
          ...group,
          items: Array.isArray(group.items)
            ? group.items.filter(
                (item) => !(typeof item?.name === 'string' && item.name.startsWith('dsh-csmm:')),
              )
            : [],
        }))
      : [],
    customs: Array.isArray(doc.customs) ? doc.customs : [],
    skills: Array.isArray(doc.skills) ? doc.skills : [],
    servers: Array.isArray(doc.servers) ? doc.servers : [],
    skillPolicy: Array.isArray(doc.skillPolicy)
      ? doc.skillPolicy.filter(
          (record): record is SkillPolicyRecord =>
            !!record &&
            typeof record === 'object' &&
            typeof record.name === 'string' &&
            record.name.trim().length > 0 &&
            typeof record.source === 'string' &&
            record.source.trim().length > 0 &&
            (record.scope?.kind === 'global' ||
              (record.scope?.kind === 'workspace' && typeof record.scope.id === 'string')) &&
            (record.state === 'on' || record.state === 'off') &&
            (record.cwd === undefined || typeof record.cwd === 'string'),
        )
      : [],
    disabledPrompts: Array.isArray(doc.disabledPrompts)
      ? doc.disabledPrompts.filter(
          (name): name is string => typeof name === 'string' && !name.startsWith('dsh-csmm:'),
        )
      : [],
  }
}
