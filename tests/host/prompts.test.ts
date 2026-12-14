import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  listPresetCatalogs,
  listRegisteredPrompts,
  mergeToolCatalogs,
} from '../../src/host/prompts'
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
    {
      id: 'alt',
      prompts: [view('tool-schema:grep', 'tool'), view('tool-schema:web_search', 'tool')],
    },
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
  assert.deepEqual(
    prompts.map((item) => item.name),
    ['section:default', 'tool-schema:grep'],
  )
  assert.deepEqual(disposed, ['default'])
})

test('a failing non-default preset is skipped instead of failing the whole catalog', async () => {
  const disposed: string[] = []
  const logged: string[] = []
  const originalWrite = process.stderr.write
  process.stderr.write = ((chunk: string | Uint8Array) => {
    logged.push(String(chunk))
    return true
  }) as typeof process.stderr.write
  try {
    const prompts = await listPresetCatalogs(
      {
        assemble: async (context) => {
          if (String(context?.scope) === 'alt') throw new Error('alt assemble down')
          return {
            sections: [{ name: 'section:default', text: 'd' }],
            tools: [{ name: 'grep' }],
          }
        },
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
    // 单个非默认预设组装失败只降级该切片：默认预设内容仍在，失败预设被跳过。
    assert.deepEqual(
      prompts.map((item) => item.name),
      ['section:default', 'tool-schema:grep'],
    )
    assert.deepEqual(disposed.sort(), ['alt', 'default'])
    assert.ok(
      logged.some((line) => line.includes('preset.catalog_partial') && line.includes('alt')),
      'expected a partial-catalog warning mentioning the skipped preset',
    )
  } finally {
    process.stderr.write = originalWrite
  }
})

test('a failing default preset still fails the catalog', async () => {
  await assert.rejects(
    () =>
      listPresetCatalogs(
        {
          assemble: async () => {
            throw new Error('default assemble down')
          },
        },
        {
          remoteExportList: async () => ({ presets: [{ id: 'default', isDefault: true }] }),
          acquireScope: async (id) => ({
            key: id,
            [Symbol.asyncDispose]: async () => undefined,
          }),
        },
      ),
    /default assemble down/,
  )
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
  assert.deepEqual(
    prompts.map((item) => item.name),
    ['section:one', 'tool-schema:grep'],
  )
})

test('a host without assemble fails instead of reporting an empty catalog', async () => {
  await assert.rejects(
    () => listRegisteredPrompts({}),
    (error) => (error as { code?: string }).code === 'E_STATE',
  )
})

test('an assemble failure propagates instead of becoming an empty catalog', async () => {
  await assert.rejects(
    () =>
      listRegisteredPrompts({
        assemble: async () => {
          throw new Error('assemble down')
        },
      }),
    /assemble down/,
  )
})

test('a failing global assembly is not swallowed into an empty catalog', async () => {
  await assert.rejects(
    () =>
      listPresetCatalogs(
        {
          assemble: async () => {
            throw new Error('assemble down')
          },
        },
        undefined,
      ),
    /assemble down/,
  )
})

test('a host without preset catalogs falls back to the global assembly', async () => {
  const prompts = await listPresetCatalogs(
    {
      assemble: async () => ({ sections: [{ name: 'section:global', text: 'g' }], tools: [] }),
    },
    undefined,
  )
  assert.deepEqual(
    prompts.map((item) => item.name),
    ['section:global'],
  )
})
