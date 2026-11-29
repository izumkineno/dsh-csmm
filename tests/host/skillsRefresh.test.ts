import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SkillsRefresher } from '../../src/host/skillsRefresh'
import type { AgentLike, MaterializeOptions } from '../../src/host/materialize'

function agentAt(id: string, cwd: string): AgentLike {
  return { id, session: { cwd }, ctx: {} }
}

interface Recorder {
  agents: string[]
  disposed: number
  options: Array<MaterializeOptions & { cwd?: string }>
}

function recorder(failFor?: string): Recorder & {
  register: (agent: AgentLike, options: MaterializeOptions) => Promise<(() => void) | undefined>
} {
  const state = { agents: [], disposed: 0, options: [] } as unknown as Recorder
  return Object.assign(state, {
    register: async (agent: AgentLike, options: MaterializeOptions) => {
      if (agent.id === failFor) throw new Error('boom')
      state.agents.push(String(agent.id))
      state.options.push(options)
      return () => {
        state.disposed += 1
      }
    },
  })
}

test('refreshAll re-registers a tracked agent and disposes the previous pass', async () => {
  const rec = recorder()
  const refresher = new SkillsRefresher({
    home: '/home/test',
    cwdOf: (agent) => agent.session?.cwd,
    register: rec.register,
  })
  refresher.add(agentAt('a1', '/repo'))

  await refresher.refreshAll()
  assert.deepEqual(rec.agents, ['a1'])
  assert.equal(rec.options[0]?.cwd, '/repo')
  assert.equal(rec.options[0]?.home, '/home/test')

  await refresher.refreshAll()
  assert.deepEqual(rec.agents, ['a1', 'a1'])
  assert.equal(rec.disposed, 1)
})

test('schedule coalesces a burst of writes into one extra pass', async () => {
  const rec = recorder()
  const refresher = new SkillsRefresher({ cwdOf: () => '/repo', register: rec.register })
  refresher.add(agentAt('a1', '/repo'))

  refresher.schedule()
  refresher.schedule()
  refresher.schedule()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.deepEqual(rec.agents, ['a1', 'a1'])
})

test('a failing registration does not stop the remaining agents', async () => {
  const rec = recorder('bad')
  const refresher = new SkillsRefresher({ cwdOf: () => '/repo', register: rec.register })
  refresher.add(agentAt('bad', '/repo'))
  refresher.add(agentAt('good', '/repo'))

  await refresher.refreshAll()
  assert.deepEqual(rec.agents, ['good'])
})
