import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createRemoteHost } from '../../src/client/hostPort'
import type { Bootstrap, Command, Scope, SkillCatalogResult, Snapshot } from '../../src/shared/types'
import { createPanelHost } from '../../src/UI-next/data/host'
import {
  assertGoldenRequest,
  assertHostError,
  errorSummary,
  withFetch,
  type Captured,
} from './wire-harness'

type WireOperation = 'load' | 'send' | 'readDshSkills'

interface WireCase {
  name: string
  operation: WireOperation
  input: { scope?: Scope; nextRoot?: string; command?: Record<string, unknown> }
  request: Record<string, unknown>
  response: Record<string, unknown>
  httpStatus: number
  expect:
    | { kind: 'bootstrap'; workspacePath: string }
    | { kind: 'revision'; revision: number }
    | { kind: 'catalog'; skills: number }
    | { kind: 'error'; code: string; status: number }
}

interface Manifest {
  route: string
  contentType: string
  workspaceRoot: string
  initialSnapshot: Snapshot
  cases: WireCase[]
}

const manifest = JSON.parse(
  readFileSync(new URL('../fixtures/host-wire/manifest.json', import.meta.url), 'utf8'),
) as Manifest

interface Driver {
  load(scope: Scope, nextRoot?: string): Promise<Bootstrap>
  send(command: Command, nextRoot?: string): Promise<void>
  listDshSkills(scope?: Scope): Promise<SkillCatalogResult>
  revision?(): number
}

function createOldDriver(): Driver {
  const host = createRemoteHost(manifest.initialSnapshot, manifest.workspaceRoot)
  return {
    load: (scope, nextRoot) => host.load(scope, nextRoot),
    send: (command, nextRoot) => host.send(command, nextRoot),
    listDshSkills: (scope) => host.listDshSkills(scope),
    revision: () => host.revision(),
  }
}

function createNewDriver(): Driver {
  const host = createPanelHost(manifest.initialSnapshot, manifest.workspaceRoot)
  return {
    load: (scope, nextRoot) => host.load(scope, nextRoot),
    send: (command, nextRoot) => host.send(command, nextRoot),
    listDshSkills: (scope) => host.listDshSkills(scope),
  }
}

async function runDriver(driver: Driver, testCase: WireCase): Promise<Captured & { revision?: number }> {
  const captured = await withFetch(
    [{ status: testCase.httpStatus, body: testCase.response }],
    async () => {
      switch (testCase.operation) {
        case 'load': {
          assert.ok(testCase.input.scope, 'load case needs a scope')
          return driver.load(testCase.input.scope, testCase.input.nextRoot)
        }
        case 'send': {
          assert.ok(testCase.input.command, 'send case needs a command')
          return driver.send(testCase.input.command as unknown as Command, testCase.input.nextRoot)
        }
        case 'readDshSkills':
          return driver.listDshSkills(testCase.input.scope)
      }
    },
  )
  return { ...captured, revision: driver.revision?.() }
}

function assertExpected(testCase: WireCase, result: Captured & { revision?: number }): void {
  const expected = testCase.expect
  if (expected.kind === 'error') {
    assertHostError(result.error, expected.code, expected.status)
    return
  }
  assert.equal(result.error, undefined, testCase.name + ': unexpected error')
  if (expected.kind === 'bootstrap') {
    const bootstrap = result.value as Bootstrap
    assert.equal(bootstrap.workspaces[0]?.path, expected.workspacePath)
    return
  }
  if (expected.kind === 'catalog') {
    const catalog = result.value as SkillCatalogResult
    assert.equal(catalog.skills.length, expected.skills)
    return
  }
  assert.equal(result.value, undefined)
  if (result.revision !== undefined) assert.equal(result.revision, expected.revision)
}

for (const testCase of manifest.cases) {
  test('host diff: ' + testCase.name, async () => {
    const oldResult = await runDriver(createOldDriver(), testCase)
    const newResult = await runDriver(createNewDriver(), testCase)

    assertGoldenRequest({
      route: manifest.route,
      contentType: manifest.contentType,
      expected: testCase.request,
      calls: oldResult.calls,
    })
    assertGoldenRequest({
      route: manifest.route,
      contentType: manifest.contentType,
      expected: testCase.request,
      calls: newResult.calls,
    })
    assert.deepEqual(oldResult.calls, newResult.calls)

    assertExpected(testCase, oldResult)
    assertExpected(testCase, newResult)

    if (testCase.expect.kind === 'error') {
      assert.deepEqual(errorSummary(oldResult.error), errorSummary(newResult.error))
    } else {
      assert.deepEqual(oldResult.value, newResult.value)
    }
  })
}
