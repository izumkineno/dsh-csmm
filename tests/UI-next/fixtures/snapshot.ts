import type { Bootstrap, Snapshot } from '../../../src/shared/types'

export function createBootstrap(patch: Partial<Bootstrap> = {}): Bootstrap {
  return {
    workspaces: [],
    activeGroup: {},
    sections: [],
    skills: [],
    servers: [],
    groups: [],
    customs: [],
    disabledPrompts: [],
    copy: {
      skillDir: '',
      refreshServers: '',
      newSkillText: '',
      newSkillDesc: '',
      oauthOn: '',
      oauthOff: '',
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
