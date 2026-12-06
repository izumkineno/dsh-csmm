/** 面板宿主适配接口与 RPC 调用封装。 */

import type {
  Bootstrap,
  CommandInput,
  DshSkillDetailResult,
  McpProbeOutcome,
  McpServerRecord,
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
} from '../../shared/types'
import { createRpcSession } from '../../client/rpc'

/** 面板的宿主适配接口；只暴露面板需要的 RPC，不暴露传输实现细节。 */
export interface PanelHost {
  load(scope: Scope, workspaceRoot?: string): Promise<Bootstrap>
  snapshot(scope?: Scope): Promise<Snapshot>
  send(command: CommandInput, workspaceRoot?: string): Promise<void>
  testConnection(server: McpServerRecord): Promise<McpProbeOutcome>
  listPrompts(sessionId?: string, presetId?: string): Promise<PromptSectionView[]>
  listDshSkills(scope?: Scope): Promise<SkillCatalogResult>
  getSkillTexts(names: string[], scope?: Scope): Promise<SkillTextsResult>
  getDshSkill(name: string, scope?: Scope): Promise<DshSkillDetailResult>
  saveDshSkillSource(
    name: string,
    text: string,
    expectedSha256: string,
    scope: Scope,
  ): Promise<SkillSourceSaveResult>
  listDshSkillBackups(name: string, scope: Scope): Promise<SkillSourceBackupsResult>
  restoreDshSkillBackup(
    name: string,
    file: string,
    expectedSha256: string,
    scope: Scope,
  ): Promise<SkillSourceRestoreResult>
  listStoreLocks(scope?: Scope): Promise<StoreLockInspection[]>
  clearStoreLock(
    kind: 'global' | 'workspace',
    id: string | undefined,
    expectedFingerprint: string,
  ): Promise<StoreLockClearResult>
}

export function createPanelHost(initial?: Snapshot, workspaceRoot?: string): PanelHost {
  const rpc = createRpcSession(initial, workspaceRoot)
  return {
    load: (scope, root) => rpc.load(scope, root),
    snapshot: (scope) => rpc.snapshot(scope),
    send: (command, root) => rpc.send(command, root),
    testConnection: (server) => rpc.testConnection(server),
    listPrompts: (sessionId, presetId) => rpc.listPrompts(sessionId, presetId),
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
