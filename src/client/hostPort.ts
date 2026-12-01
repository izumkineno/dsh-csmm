import type { HostPort } from '../UI/contracts'
import type {
  Command,
  DshSkillDetailResult,
  PromptSectionView,
  Scope,
  SkillCatalogResult,
  SkillSourceBackupsResult,
  SkillSourceRestoreResult,
  SkillSourceSaveResult,
  SkillTextsResult,
  Snapshot,
  StoreLockClearResult,
  StoreLockInspection,
} from '../shared/types'
import { createRpcSession } from './rpc'

export { HostError, requestRpc } from './rpc'
export type { RpcResponse } from './rpc'

export interface RemoteHost extends HostPort {
  snapshot(scope?: Scope): Promise<Snapshot>
  dispatch(command: Command): Promise<Snapshot>
  revision(): number
  listPrompts(sessionId?: string): Promise<PromptSectionView[]>
  listDshSkills(scope?: Scope): Promise<SkillCatalogResult>
  getSkillTexts(names: string[], scope?: Scope): Promise<SkillTextsResult>
  getDshSkill(name: string, scope?: Scope): Promise<DshSkillDetailResult>
  saveDshSkillSource(name: string, text: string, expectedSha256: string, scope: Scope): Promise<SkillSourceSaveResult>
  listDshSkillBackups(name: string, scope: Scope): Promise<SkillSourceBackupsResult>
  restoreDshSkillBackup(name: string, file: string, expectedSha256: string, scope: Scope): Promise<SkillSourceRestoreResult>
  listStoreLocks(scope?: Scope): Promise<StoreLockInspection[]>
  clearStoreLock(kind: 'global' | 'workspace', id: string | undefined, expectedFingerprint: string): Promise<StoreLockClearResult>
}

export function createRemoteHost(snapshot: Snapshot, workspaceRoot?: string): RemoteHost {
  const rpc = createRpcSession(snapshot, workspaceRoot)
  return {
    bootstrap: () => rpc.bootstrap(),
    snapshot: (scope) => rpc.snapshot(scope),
    dispatch: (command) => rpc.dispatch(command),
    revision: () => rpc.revision(),
    load: (scope, nextRoot) => rpc.load(scope, nextRoot),
    send: (command, nextRoot) => rpc.send(command as unknown as Command, nextRoot),
    testConnection: (server) => rpc.testConnection(server),
    listPrompts: (sessionId?: string, presetId?: string) => rpc.listPrompts(sessionId, presetId),
    listDshSkills: (scope) => rpc.listDshSkills(scope),
    getSkillTexts: (names, scope) => rpc.getSkillTexts(names, scope),
    getDshSkill: (name, scope) => rpc.getDshSkill(name, scope),
    saveDshSkillSource: (name, text, expectedSha256, scope) =>
      rpc.saveDshSkillSource(name, text, expectedSha256, scope),
    listDshSkillBackups: (name, scope) => rpc.listDshSkillBackups(name, scope),
    restoreDshSkillBackup: (name, file, expectedSha256, scope) =>
      rpc.restoreDshSkillBackup(name, file, expectedSha256, scope),
    listStoreLocks: (scope) => rpc.listStoreLocks(scope),
    clearStoreLock: (kind, id, expectedFingerprint) =>
      rpc.clearStoreLock(kind, id, expectedFingerprint),
  }
}
