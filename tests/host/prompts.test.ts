import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listPresetCatalogs, listRegisteredPrompts, mergeToolCatalogs } from '../../src/host/prompts'
import type { PromptSectionView } from '../../src/shared/types'

test('prompt list excludes internal dsh-csmm sections', async () => {
  const out = await listRegisteredPrompts({
    assemble: async () => ({
      sections: [
        { name: 'dsh-csmm:prompts', text: 'internal' },
        { name: 'harness:identity', text: 'identity' },
      ],
      contexts: [{ name: 'context:file-reference', text: 'ctx' }],
      tools: [],
    }),
  })
  assert.deepEqual(
    out.map((item) => item.name),
    ['harness:identity', 'context:file-reference'],
  )
})

function view(name: string, kind: PromptSectionView['kind']): PromptSectionView {
  return { name, text: name, tokens: 1, kind }
}

test('merging preset catalogs keeps the base sections and dedupes tools', () => {
  const base = {
    id: 'default',
    prompts: [view('tool-schema:grep', 'tool'), view('section:a', 'section')],
  }
  const merged = mergeToolCatalogs(base, [
    { id: 'alt', prompts: [view('tool-schema:grep', 'tool'), view('tool-schema:web_search', 'tool')] },
    { id: 'ops', prompts: [view('tool-schema:web_search', 'tool'), view('context:c', 'context')] },
  ])
  assert.deepEqual(
    merged.map((item) => item.name),
    ['tool-schema:grep', 'section:a', 'tool-schema:web_search'],
  )
  const grep = merged.find((item) => item.name === 'tool-schema:grep')
  assert.deepEqual(grep?.source?.presets, ['default', 'alt'])
  const webSearch = merged.find((item) => item.name === 'tool-schema:web_search')
  assert.deepEqual(webSearch?.source?.presets, ['alt', 'ops'])
  assert.equal(webSearch?.source?.label, 'DSH 内置')
})

test('preset catalog union keeps the default sections and merges tools', async () => {
  const catalogs: Record<
    string,
    { sections: Array<{ name: string; text: string }>; tools: Array<{ name: string }> }
  > = {
    default: { sections: [{ name: 'section:default', text: 'd' }], tools: [{ name: 'grep' }] },
    alt: {
      sections: [{ name: 'section:alt', text: 'a' }],
      tools: [{ name: 'grep' }, { name: 'web_search' }],
    },
  }
  const disposed: string[] = []
  const prompts = await listPresetCatalogs(
    {
      assemble: async (context) => catalogs[String(context?.scope)] ?? { sections: [], tools: [] },
    },
    {
      remoteExportList: async () => ({
        presets: [{ id: 'default', isDefault: true }, { id: 'alt' }],
      }),
      acquireScope: async (id) => ({
        key: id,
        [Symbol.asyncDispose]: async () => {
          disposed.push(id)
        },
      }),
    },
  )
  assert.deepEqual(
    prompts.map((item) => item.name),
    ['section:default', 'tool-schema:grep', 'tool-schema:web_search'],
  )
  assert.deepEqual(disposed.sort(), ['alt', 'default'])
})

test('a broken preset is skipped without failing the catalog', async () => {
  const disposed: string[] = []
  const prompts = await listPresetCatalogs(
    {
      assemble: async (context) =>
        String(context?.scope) === 'default'
          ? { sections: [{ name: 'section:default', text: 'd' }], tools: [{ name: 'grep' }] }
          : { sections: [], tools: [] },
    },
    {
      remoteExportList: async () => ({
        presets: [{ id: 'default', isDefault: true }, { id: 'broken' }],
      }),
      acquireScope: async (id) => {
        if (id === 'broken') throw new Error('broken')
        return {
          key: id,
          [Symbol.asyncDispose]: async () => {
            disposed.push(id)
          },
        }
      },
    },
  )
  assert.deepEqual(prompts.map((item) => item.name), ['section:default', 'tool-schema:grep'])
  assert.deepEqual(disposed, ['default'])
})

test('an explicit preset id only assembles that preset', async () => {
  const prompts = await listPresetCatalogs(
    {
      assemble: async () => ({
        sections: [{ name: 'section:one', text: '1' }],
        tools: [{ name: 'grep' }],
      }),
    },
    { acquireScope: async (id) => ({ key: id, [Symbol.asyncDispose]: async () => undefined }) },
    'one',
  )
  assert.deepEqual(prompts.map((item) => item.name), ['section:one', 'tool-schema:grep'])
})

test('a host without preset catalogs falls back to the global assembly', async () => {
  const prompts = await listPresetCatalogs(
    {
      assemble: async () => ({ sections: [{ name: 'section:global', text: 'g' }], tools: [] }),
    },
    undefined,
  )
  assert.deepEqual(prompts.map((item) => item.name), ['section:global'])
})
