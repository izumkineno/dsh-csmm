/** secrets.json 的读写、补丁与脱敏边界。 */

import { mkdirSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { SecretsDocument, ServerSecrets } from '../shared/types'
import { readSecretsFile, StoreError, writeSecretsFile } from './store'

type SecretsMutator = (document: SecretsDocument) => SecretsDocument | void

function invalid(message: string): StoreError {
  return new StoreError('E_SCHEMA', `invalid secrets document: ${message}`)
}

function isStringMap(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.values(value as Record<string, unknown>).every((item) => typeof item === 'string')
}

/** 校验运行时写入的部分；未知的顶层键保持不动。 */
function assertSecretsDocument(value: unknown): asserts value is SecretsDocument {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('expected an object')
  const document = value as Partial<SecretsDocument>
  if (document.schemaVersion !== 1) throw invalid('unsupported schemaVersion')
  const servers = document.servers
  if (!servers || typeof servers !== 'object' || Array.isArray(servers)) throw invalid('servers must be an object')
  for (const [name, secrets] of Object.entries(servers)) {
    if (!secrets || typeof secrets !== 'object' || Array.isArray(secrets)) {
      throw invalid(`servers.${name} must be an object`)
    }
    const entry = secrets as Partial<ServerSecrets>
    if (!isStringMap(entry.env)) throw invalid(`servers.${name}.env must map strings to strings`)
    if (!isStringMap(entry.headers)) throw invalid(`servers.${name}.headers must map strings to strings`)
  }
}

/**
 * secrets.json 的进程级唯一写入者（设计 §8.1）。
 *
 * 同一绝对路径的更新按 FIFO 串行：临界区重新读取文件、应用 mutator 并原子写入，
 * 因此并发 service 或并发密钥更新不会丢失彼此的键。失败的更新不会阻塞后续更新。
 */
export class SecretsWriter {
  /** 跨实例共享：本进程内所有写入者在同一路径上串行。 */
  private static readonly queues = new Map<string, Promise<void>>()

  async update(secretsPath: string, mutate: SecretsMutator): Promise<void> {
    const file = resolve(secretsPath)
    const key = process.platform === 'win32' ? file.toLowerCase() : file
    const previous = SecretsWriter.queues.get(key) ?? Promise.resolve()
    const next = previous.then(
      () => this.applyUpdate(file, mutate),
      () => this.applyUpdate(file, mutate),
    )
    const tail = next.catch(() => undefined)
    SecretsWriter.queues.set(key, tail)
    void tail.finally(() => {
      if (SecretsWriter.queues.get(key) === tail) SecretsWriter.queues.delete(key)
    })
    return next
  }

  /**
   * 供无法 await 的调用者使用的同步变体：service 在同步命令锁内写入。
   * 与上面的异步 FIFO 混用是安全的，因为两个临界区在读取到写入之间完全同步
   *（applyUpdate 只在读取*之前* await mkdir），Node 单线程无法交错执行。后运行者
   * 会重新读取前者的结果，因此不会丢键；只有最后写入顺序取决于调度器。
   * updateSync 本身不排队，因此调用者不得依赖它排在已排队的 update() 之后 ——
   * 只把它用于同步命令写入。
   */
  updateSync(secretsPath: string, mutate: SecretsMutator): void {
    const file = resolve(secretsPath)
    mkdirSync(dirname(file), { recursive: true })
    const current = readSecretsFile(file)
    const next = mutate(current) ?? current
    assertSecretsDocument(next)
    writeSecretsFile(file, next)
  }

  async read(secretsPath: string): Promise<SecretsDocument> {
    return readSecretsFile(resolve(secretsPath))
  }

  private async applyUpdate(file: string, mutate: SecretsMutator): Promise<void> {
    await mkdir(dirname(file), { recursive: true })
    const current = readSecretsFile(file)
    const result = mutate(current)
    const next = result ?? current
    assertSecretsDocument(next)
    writeSecretsFile(file, next)
  }
}

export const secretsWriter = new SecretsWriter()

/** 读取某个服务器的密钥；条目缺失时返回空 env/headers。 */
export async function readServerSecrets(
  secretsPath: string,
  serverName: string,
): Promise<ServerSecrets> {
  const document = await secretsWriter.read(secretsPath)
  return document.servers[serverName] ?? { env: {}, headers: {} }
}
