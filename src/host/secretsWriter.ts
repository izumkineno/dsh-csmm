import { mkdirSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { SecretsDocument, ServerSecrets, ServerSecretsPatch } from '../shared/types'
import {
  emptySecrets,
  readSecretsFile,
  StoreError,
  writeSecretsFile,
} from './store'
import { applyServerSecretsPatch } from './mcp/tokens'

export type SecretsMutator = (document: SecretsDocument) => SecretsDocument | void

function invalid(message: string): StoreError {
  return new StoreError('E_SCHEMA', `invalid secrets document: ${message}`)
}

function isStringMap(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.values(value as Record<string, unknown>).every((item) => typeof item === 'string')
}

/** Validate the parts the runtime writes; unknown top-level keys stay untouched. */
export function assertSecretsDocument(value: unknown): asserts value is SecretsDocument {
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
 * The single process-wide writer for secrets.json (design §8.1).
 *
 * Updates for the same absolute path are serialized FIFO: the critical section re-reads the
 * file, applies the mutator and writes atomically, so concurrent services or concurrent secret
 * updates cannot drop each other's keys. A failed update never blocks later updates.
 */
export class SecretsWriter {
  /** Shared across instances: every writer in this process serializes on the same path. */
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
   * Synchronous variant for callers that cannot await: the service writes inside its
   * synchronous command lock. Mixing it with the async FIFO above is safe, because BOTH critical
   * sections are fully synchronous between their read and their write (applyUpdate only awaits
   * mkdir *before* reading), so Node's single thread cannot interleave them. Whichever runs
   * later re-reads the other's result, so no key is lost; only the last-writer ordering is
   * scheduler-dependent. updateSync is not itself queued, so callers must not rely on it
   * ordering after an already-queued update() — use it only for synchronous command writes.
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

/** Read one server's secrets; absent entries yield empty env/headers. */
export async function readServerSecrets(
  secretsPath: string,
  serverName: string,
): Promise<ServerSecrets> {
  const document = await secretsWriter.read(secretsPath)
  return document.servers[serverName] ?? { env: {}, headers: {} }
}

/** Merge a patch (env/headers) into one server's secrets through the writer. */
export async function updateServerSecrets(
  secretsPath: string,
  serverName: string,
  patch: ServerSecretsPatch,
): Promise<void> {
  await secretsWriter.update(secretsPath, (document) => {
    const current = document.servers[serverName] ?? { env: {}, headers: {} }
    const next = applyServerSecretsPatch(current, patch)
    document.servers = { ...document.servers, [serverName]: next }
    return document
  })
}

export { emptySecrets }
