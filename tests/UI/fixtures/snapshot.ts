import type { Bootstrap, McpServerRecord, Snapshot } from '../../../src/shared/types'
import { serverKey } from '../../../src/shared/types'

export function createBootstrap(patch: Partial<Bootstrap> = {}): Bootstrap {
  const servers: McpServerRecord[] = patch.servers ?? []
  return {
    workspaces: [],
    activeGroup: {},
    sections: [],
    skills: [],
    servers,
    mcpServers:
      patch.mcpServers ??
      servers.map((server) => ({
        ...server,
        serverKey: serverKey(server, server.name),
        inherited: false,
        health: server.enabled === false ? 'disabled' : 'unknown',
        toolCount: 0,
      })),
    dshMcpServers: [],
    groups: [],
    customs: [],
    disabledPrompts: [],
    copy: {
      skillDir: '',
      refreshServers: '',
      newSkillText: '',
      newSkillDesc: '',
      serverSaved: '',
      rawSaved: '',
      formTesting: '',
      restart: '',
      configEdit: '',
      toolSaved: '',
      appTag: '',
      scopeHint: '',
    },
    ...patch,
  }
}

export function createSnapshot(
  patch: {
    revision?: number
    diagnostics?: Snapshot['diagnostics']
    bootstrap?: Partial<Bootstrap>
  } = {},
): Snapshot {
  return {
    revision: patch.revision ?? 1,
    diagnostics: patch.diagnostics ?? [],
    bootstrap: createBootstrap(patch.bootstrap),
  }
}
