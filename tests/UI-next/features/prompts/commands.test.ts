import { describe, expect, it } from 'vitest'
import type { CustomPromptRecord } from '../../../../src/shared/types'
import {
  deleteCustomCommand,
  saveCustomCommand,
  toggleCustomCommand,
} from '../../../../src/UI-next/features/prompts/commands'

const scope = { kind: 'workspace', id: 'w1' } as const
const record: CustomPromptRecord = {
  id: 'c1',
  title: '规则',
  scope,
  text: 'body',
  enabled: true,
}

describe('custom prompt commands', () => {
  it('saves a copy of the record and scope', () => {
    const command = saveCustomCommand(scope, record)
    expect(command).toEqual({
      type: 'custom.save',
      scope: { kind: 'workspace', id: 'w1' },
      custom: record,
    })
    if (command.type !== 'custom.save') throw new Error('unexpected command')
    expect(command.scope).not.toBe(scope)
    expect(command.custom.scope).not.toBe(record.scope)
  })

  it('builds toggle and delete commands', () => {
    expect(toggleCustomCommand(scope, 'c1')).toEqual({
      type: 'custom.toggle',
      scope,
      id: 'c1',
    })
    expect(deleteCustomCommand(scope, 'c1')).toEqual({
      type: 'custom.delete',
      scope,
      id: 'c1',
    })
  })
})
