import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readServerSecrets, SecretsWriter } from '../../../src/host/secretsWriter'
import { readSecretsFile, StoreError } from '../../../src/host/store'
import { applyServerSecretsPatch } from '../../../src/host/mcp/tokens'
import type { SecretsDocument, ServerSecretsPatch } from '../../../src/shared/types'

function tempSecretsPath(): string {
  return join(mkdtempSync(join(tmpdir(), 'csmm-secrets-')), 'secrets.json')
}

function readJson(file: string): SecretsDocument {
  return JSON.parse(readFileSync(file, 'utf8')) as SecretsDocument
}

const patchWriter = new SecretsWriter()

function patchServerSecrets(
  file: string,
  serverName: string,
  patch: ServerSecretsPatch,
): Promise<void> {
  return patchWriter.update(file, (document) => {
    const current = document.servers[serverName] ?? { env: {}, headers: {} }
    document.servers = {
      ...document.servers,
      [serverName]: applyServerSecretsPatch(current, patch),
    }
    return document
  })
}

test('S1: two services writing one secrets file concurrently never lose keys', async () => {
  const file = tempSecretsPath()
  const serviceA = new SecretsWriter()
  const serviceB = new SecretsWriter()
  await Promise.all(
    Array.from({ length: 20 }, (_, index) =>
      index % 2 === 0
        ? serviceA.update(file, (document) => {
            document.servers.a = {
              env: { ...document.servers.a?.env, ['A' + index]: 'a' },
              headers: {},
            }
            return document
          })
        : serviceB.update(file, (document) => {
            document.servers.b = {
              env: { ...document.servers.b?.env, ['B' + index]: 'b' },
              headers: {},
            }
            return document
          }),
    ),
  )
  const document = readJson(file)
  assert.equal(Object.keys(document.servers.a.env).length, 10)
  assert.equal(Object.keys(document.servers.b.env).length, 10)
})

test('S2: concurrent updates for one server keep every key and every header', async () => {
  const file = tempSecretsPath()
  await Promise.all(
    Array.from({ length: 30 }, (_, index) =>
      patchServerSecrets(file, 'github', {
        env: { ['KEY_' + index]: 'v' + index },
        headers: { ['X-' + index]: 'h' + index },
      }),
    ),
  )
  const secrets = await readServerSecrets(file, 'github')
  assert.equal(Object.keys(secrets.env).length, 30)
  assert.equal(Object.keys(secrets.headers).length, 30)
})

test('S3: a generic writer update interleaved with patch writes keeps env and headers', async () => {
  const file = tempSecretsPath()
  const writer = new SecretsWriter()
  await Promise.all([
    writer.update(file, (document) => {
      document.servers.srv = { env: { SEED: '1' }, headers: { 'X-SEED': '1' } }
      return document
    }),
    ...Array.from({ length: 10 }, (_, index) =>
      patchServerSecrets(file, 'srv', { env: { ['E' + index]: 'x' } }),
    ),
  ])
  const secrets = await readServerSecrets(file, 'srv')
  assert.equal(secrets.env.SEED, '1')
  assert.equal(secrets.headers['X-SEED'], '1')
  assert.equal(Object.keys(secrets.env).length, 11)
})

test('a missing file reads as an empty document and invalid mutators are rejected', async () => {
  const file = tempSecretsPath()
  assert.deepEqual(readSecretsFile(file), { schemaVersion: 1, servers: {} })
  const writer = new SecretsWriter()
  await assert.rejects(
    writer.update(file, () => ({ schemaVersion: 2, servers: {} }) as never),
    (error: unknown) => error instanceof StoreError && error.code === 'E_SCHEMA',
  )
})

test('S5: unknown top-level keys survive a read-merge-write round-trip', async () => {
  const file = tempSecretsPath()
  await patchServerSecrets(file, 'srv', { env: { A: '1' } })
  const document = readJson(file)
  writeWithExtra(file, { ...document, futureKey: { nested: true } })
  await patchServerSecrets(file, 'srv', { env: { B: '2' } })
  const after = readJson(file) as SecretsDocument & { futureKey?: unknown }
  assert.deepEqual(after.futureKey, { nested: true })
  assert.equal(after.servers.srv.env.A, '1')
  assert.equal(after.servers.srv.env.B, '2')
})

function writeWithExtra(file: string, document: unknown): void {
  writeFileSync(file, JSON.stringify(document, null, 2) + '\n', { mode: 0o600 })
}

test('mixing synchronous command writes with queued async writes never loses keys', async () => {
  const file = tempSecretsPath()
  const writer = new SecretsWriter()
  await patchServerSecrets(file, 'srv', { env: { SEED: '1' } })

  const queued = patchServerSecrets(file, 'srv', { env: { ASYNC: '1' } })
  writer.updateSync(file, (document) => {
    const current = document.servers.srv
    document.servers.srv = { ...current, env: { ...current.env, SYNC: '1' } }
    return document
  })
  await queued
  const first = await readServerSecrets(file, 'srv')
  assert.equal(first.env.SEED, '1')
  assert.equal(first.env.ASYNC, '1')
  assert.equal(first.env.SYNC, '1')

  await Promise.all(
    Array.from({ length: 10 }, (_, index) =>
      Promise.all([
        patchServerSecrets(file, 'srv', { env: { ['ASYNC_' + index]: 'a' } }),
        Promise.resolve().then(() =>
          writer.updateSync(file, (document) => {
            const current = document.servers.srv
            document.servers.srv = {
              ...current,
              env: { ...current.env, ['SYNC_' + index]: 's' },
            }
            return document
          }),
        ),
      ]),
    ),
  )
  const finalSecrets = await readServerSecrets(file, 'srv')
  for (let index = 0; index < 10; index += 1) {
    assert.equal(finalSecrets.env['ASYNC_' + index], 'a')
    assert.equal(finalSecrets.env['SYNC_' + index], 's')
  }
})
