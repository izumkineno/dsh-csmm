#!/usr/bin/env node

/** 抓取宿主 RPC 响应为 host-wire golden fixtures。 */
import { readFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'

const ROUTE = '/dsh-csmm/rpc'
const ROOT = 'E:/fixtures/dsh-csmm-workspace'
const ROOT_NEXT = 'E:/fixtures/dsh-csmm-workspace-2'

const COPY = {
  skillDir: 'skills',
  refreshServers: 'Refresh servers',
  newSkillText: 'New skill text',
  newSkillDesc: 'New skill description',
  oauthOn: 'OAuth on',
  oauthOff: 'OAuth off',
  serverSaved: 'Server saved',
  rawSaved: 'Raw text saved',
  formTesting: 'Testing connection',
  restart: 'Restart required',
  configEdit: 'Edit config',
  toolSaved: 'Tools saved',
  appTag: 'dsh-csmm',
  scopeHint: 'Current scope',
}

function bootstrap(root) {
  return {
    workspaces: [
      {
        id: 'ws-demo',
        title: 'Demo Workspace',
        path: root,
        trusted: true,
        current: true,
      },
    ],
    sections: [],
    skills: [],
    servers: [],
    groups: [
      {
        id: 'group-demo',
        name: 'Demo Group',
        scope: { kind: 'global' },
        enabled: true,
        items: [],
      },
    ],
    customs: [],
    activeGroup: { global: 'group-demo' },
    disabledPrompts: [],
    copy: COPY,
  }
}

function snapshot(revision, root = ROOT) {
  return { revision, bootstrap: bootstrap(root), diagnostics: [] }
}

function success(snapshotValue) {
  return { ok: true, snapshot: snapshotValue }
}

function failure(code, message) {
  return { ok: false, error: { code, message } }
}

export function buildManifest() {
  const globalScope = { kind: 'global' }
  const workspaceScope = { kind: 'workspace', id: 'ws-demo' }
  return {
    schemaVersion: 1,
    route: ROUTE,
    contentType: 'application/json',
    synthetic: true,
    workspaceRoot: ROOT,
    initialSnapshot: snapshot(7),
    cases: [
      {
        name: 'load-global',
        operation: 'load',
        input: { scope: globalScope },
        request: { method: 'snapshot', scope: globalScope, workspaceRoot: ROOT },
        response: success(snapshot(7)),
        httpStatus: 200,
        expect: { kind: 'bootstrap', workspacePath: ROOT },
      },
      {
        name: 'load-root-switch',
        operation: 'load',
        input: { scope: workspaceScope, nextRoot: ROOT_NEXT },
        request: { method: 'snapshot', scope: workspaceScope, workspaceRoot: ROOT_NEXT },
        response: success(snapshot(9, ROOT_NEXT)),
        httpStatus: 200,
        expect: { kind: 'bootstrap', workspacePath: ROOT_NEXT },
      },
      {
        name: 'send-skill-copy',
        operation: 'send',
        input: {
          command: {
            type: 'skill.copy',
            from: globalScope,
            to: workspaceScope,
            names: ['demo-skill'],
          },
        },
        request: {
          method: 'dispatch',
          command: {
            type: 'skill.copy',
            from: globalScope,
            to: workspaceScope,
            names: ['demo-skill'],
            expectedRevision: 7,
          },
          scope: workspaceScope,
          workspaceRoot: ROOT,
        },
        response: success(snapshot(8)),
        httpStatus: 200,
        expect: { kind: 'revision', revision: 8 },
      },
      {
        name: 'send-mcp-toggle',
        operation: 'send',
        input: {
          command: { type: 'mcp.toggle', scope: globalScope, name: 'demo-server' },
        },
        request: {
          method: 'dispatch',
          command: {
            type: 'mcp.toggle',
            scope: globalScope,
            name: 'demo-server',
            expectedRevision: 7,
          },
          scope: globalScope,
          workspaceRoot: ROOT,
        },
        response: success(snapshot(8)),
        httpStatus: 200,
        expect: { kind: 'revision', revision: 8 },
      },
      {
        name: 'read-catalog-global',
        operation: 'readDshSkills',
        input: { scope: globalScope },
        request: { method: 'skillCatalog', scope: globalScope, workspaceRoot: ROOT },
        response: {
          ok: true,
          catalog: {
            scannedAt: '2026-01-01T00:00:00.000Z',
            skills: [],
            errors: [],
            shadows: [],
            restricted: false,
          },
        },
        httpStatus: 200,
        expect: { kind: 'catalog', skills: 0 },
      },
      {
        name: 'read-catalog-untrusted',
        operation: 'readDshSkills',
        input: { scope: workspaceScope },
        request: { method: 'skillCatalog', scope: workspaceScope, workspaceRoot: ROOT },
        response: failure('E_WORKSPACE_UNTRUSTED', 'workspace is not trusted'),
        httpStatus: 403,
        expect: { kind: 'error', code: 'E_WORKSPACE_UNTRUSTED', status: 403 },
      },
      {
        name: 'send-revision-conflict',
        operation: 'send',
        input: {
          command: { type: 'mcp.toggle', scope: globalScope, name: 'demo-server' },
        },
        request: {
          method: 'dispatch',
          command: {
            type: 'mcp.toggle',
            scope: globalScope,
            name: 'demo-server',
            expectedRevision: 7,
          },
          scope: globalScope,
          workspaceRoot: ROOT,
        },
        response: failure('E_REVISION', 'revision 7 does not match 8'),
        httpStatus: 409,
        expect: { kind: 'error', code: 'E_REVISION', status: 409 },
      },
    ],
  }
}

const args = process.argv.slice(2)
if (args.includes('--check')) {
  const index = args.indexOf('--check')
  const target = args[index + 1]
  if (!target) {
    console.error('usage: node scripts/capture-host-wire.mjs --check <manifest.json>')
    process.exit(2)
  }
  const actual = JSON.parse(await readFile(target, 'utf8'))
  if (!isDeepStrictEqual(actual, buildManifest())) {
    console.error('[host-wire] manifest differs from generated golden: ' + target)
    process.exit(1)
  }
  console.log('[host-wire] manifest matches generated golden: ' + target)
} else {
  console.log(JSON.stringify(buildManifest(), null, 2))
}
