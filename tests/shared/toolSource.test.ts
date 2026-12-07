import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classifyToolSource } from '../../src/shared/toolSource'

test('MCP tool names carry an exact server identity', () => {
  assert.deepEqual(classifyToolSource('mcp__cocos__ping'), {
    kind: 'mcp',
    id: 'cocos',
    label: 'MCP · cocos',
    inferred: false,
  })
})

test('plugin prefixes and known plugin tools are grouped', () => {
  assert.deepEqual(classifyToolSource('ops_glob'), {
    kind: 'plugin',
    id: 'dsh-ops',
    label: 'dsh-ops',
    inferred: true,
  })
  assert.deepEqual(classifyToolSource('omd_state_write'), {
    kind: 'plugin',
    id: 'oh-my-dsh',
    label: 'oh-my-dsh',
    inferred: true,
  })
  assert.equal(classifyToolSource('advanced_search').id, 'free-search')
  assert.equal(classifyToolSource('audio_asset').id, 'drawai')
  assert.equal(classifyToolSource('cordis_inspect_list').id, 'cordis')
})

test('host builtins and unknown names stay distinguishable', () => {
  assert.deepEqual(classifyToolSource('web_search'), {
    kind: 'builtin',
    id: 'dsh',
    label: 'DSH 内置',
    inferred: true,
  })
  assert.deepEqual(classifyToolSource('not_a_known_tool'), {
    kind: 'unknown',
    id: 'unknown',
    label: '未分类',
    inferred: true,
  })
})
