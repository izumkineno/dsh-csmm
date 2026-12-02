import { vi } from 'vitest'
import type { PanelHost } from '../../../src/UI-next/data/host'
import { createBootstrap, createSnapshot } from './snapshot'

/** 只实现测试真正用到的 RPC；其余方法给出可调用的空实现。 */
export function createFakePanelHost(overrides: Partial<PanelHost> = {}): PanelHost {
  return {
    load: vi.fn(async () => createBootstrap()),
    snapshot: vi.fn(async () => createSnapshot()),
    send: vi.fn(async () => undefined),
    testConnection: vi.fn(),
    listPrompts: vi.fn(async () => []),
    listDshSkills: vi.fn(async () => ({ scannedAt: '', skills: [], errors: [] })),
    getSkillTexts: vi.fn(async () => ({ texts: {}, missing: [] })),
    getDshSkill: vi.fn(async () => ({ errors: [] })),
    saveDshSkillSource: vi.fn(),
    listDshSkillBackups: vi.fn(),
    restoreDshSkillBackup: vi.fn(),
    listStoreLocks: vi.fn(),
    clearStoreLock: vi.fn(),
    ...overrides,
  } as unknown as PanelHost
}
