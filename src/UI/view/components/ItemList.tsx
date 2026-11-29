import { useAppViewModel } from '../../viewmodel/useAppViewModel'
import ActiveGroupBar from './ActiveGroupBar'
import GroupStatus from './GroupStatus'
import ManageList from './ManageList'
import PromptList from './PromptList'
import { ResourceGroup, ResourceList, ResourceRow, useResourceGroups } from './ResourceList'

function ScopeTag({ scope }: { scope: 'global' | 'workspace' }) {
  return <span className="tag" title={scope === 'global' ? '定义在全局' : '定义在当前工作区'}>{scope === 'global' ? '全局' : '工作区'}</span>
}

function copiedAtLabel(at: string): string {
  const date = new Date(at)
  return Number.isNaN(date.getTime()) ? at : date.toLocaleDateString()
}

export function DshBulkBar({ selected, onCopy, onClear }: {
  selected: string[]
  onCopy: () => void
  onClear: () => void
}) {
  if (!selected.length) return null
  return (
    <div className="bulk-bar on" data-dshbulk>
      <span data-dshsel>已选 {selected.length} 个 DSH 技能</span>
      <span className="muted" data-dshbulk-note>勾选用于批量复制到当前工作区；不会加入生效配置集，也不会改变 DSH 策略。配置集成员请到配置集页勾选。</span>
      <button className="btn tiny" data-dshbulk-copy onClick={onCopy}>复制所选到工作区</button>
      <button className="btn tiny" data-dshbulk-clear onClick={onClear}>清空</button>
    </div>
  )
}

export function SkillList() {
  const { state, actions, selectors } = useAppViewModel()
  const list = selectors.filteredSkills(state)
  const dsh = selectors.filteredDshSkills(state)
  const dshGroups = selectors.dshSkillGroups(state)
  const selectedRef = state.selected.skill
  const selected = selectedRef?.kind === 'skill' ? selectedRef.name : null
  const selectedDsh = selectedRef?.kind === 'skill' && selectedRef.dsh === true
  const restricted = selectors.isRestricted(state)
  const catalog = state.catalog
  const openPlugin = (name: string) => actions.selectResource({ kind: 'skill', name })
  const openDsh = (name: string) => actions.selectResource({ kind: 'skill', name, dsh: true })
  const { isOpen, toggle } = useResourceGroups('skill')
  const searching = (state.q.skill || '').trim().length > 0
  const groupOpen = (id: string) => isOpen(id, searching)
  const filterActive = state.skillFilter !== 'all' || state.dshSourceFilter !== 'all' || searching
  const sources = selectors.dshSourceOptions(state)
  const clearFilters = () => {
    actions.setSkillFilter('all')
    actions.setDshSourceFilter('all')
    actions.setQuery('skill', '')
  }

  return (
    <ResourceList
      search={{
        id: 'skillSearch',
        value: state.q.skill || '',
        onChange: (value) => actions.setQuery('skill', value),
        placeholder: '搜索技能…',
        title: '在当前作用域可见的全部技能中搜索，跨切换标签保留',
        ariaLabel: '搜索技能',
      }}
      actions={
        <>
          <label className="filter-line" title="按当前作用域的启用状态筛选技能">
            <span>技能</span>
            <select className="filter-select" data-skfilter value={state.skillFilter}
              onChange={(e) => actions.setSkillFilter(e.target.value as 'all' | 'disabled' | 'override')}>
              <option value="all">全部</option>
              <option value="disabled">已停用</option>
              <option value="override">本层覆盖</option>
            </select>
          </label>
          <label className="filter-line" title="按 DSH 技能来源筛选">
            <span>DSH 来源</span>
            <select className="filter-select" data-dshsourcefilter value={state.dshSourceFilter}
              onChange={(e) => actions.setDshSourceFilter(e.target.value)}>
              <option value="all">全部来源</option>
              {sources.map((source) => <option key={source} value={source}>{source}</option>)}
            </select>
          </label>
          <span className="muted" data-skill-filter-count>结果：插件 {list.length} / DSH {dsh.length}</span>
          <button className="btn small" data-sktool="add" disabled={restricted}
            title={restricted ? '当前工作区未受信任，信任后才能导入技能' : '从 .md 文件或技能目录导入'}
            onClick={() => actions.openSkillAdd()}>+ 添加</button>
          <button className="btn small" data-sktool="migrate" onClick={() => actions.openMigrate(state.skillSel)}>复制到…</button>
          <button className="btn small" data-sktool="path" title="复制选中技能的磁盘路径"
            onClick={() => actions.openSkillDir()}>复制路径</button>
          <button className="btn small" data-sktool="refresh" disabled={catalog.status === 'loading'}
            title="刷新 DSH 技能注册表（只读）" onClick={() => actions.loadDshSkills()}>
            {catalog.status === 'loading' ? '刷新中…' : '刷新'}
          </button>
        </>
      }
      footer={
        <>
          {state.skillSel.length > 0 && (
            <div className="bulk-bar on">
              <span>已选 {state.skillSel.length}</span>
              <button className="btn tiny" data-skbulk="migrate" onClick={() => actions.openMigrate(state.skillSel)}>复制</button>
              <button className="btn tiny" data-skbulk="clear" onClick={() => actions.setSkillSel([])}>清空</button>
            </div>
          )}
          <DshBulkBar selected={state.dshSel}
            onCopy={() => { void actions.copyDshSkillsToWorkspace(state.dshSel) }}
            onClear={() => actions.setDshCheck([])} />
          <label className="toggle-line" title="同时隐藏本插件 bundled 技能与 DSH source=bundled 技能">
            <input id="pluginToggle" type="checkbox" checked={state.showPlugin !== false}
              onChange={(e) => actions.setShowPlugin(e.target.checked)} /> 显示内置来源技能</label>
        </>
      }
    >
      {filterActive && list.length === 0 && dsh.length === 0 && (
        <div className="sub-empty" data-skill-filter-empty>
          当前筛选没有匹配的技能。
          <button className="btn tiny" data-skill-filter-clear onClick={clearFilters}>清除筛选</button>
        </div>
      )}
      <ResourceGroup groupId="skill:plugin" title="本插件技能" count={list.length}
        open={groupOpen('skill:plugin')} onToggle={() => toggle('skill:plugin')}
        empty={list.length === 0 ? (
          searching || state.skillFilter !== 'all'
            ? <div className="sub-empty">没有匹配的本插件技能</div>
            : <div className="sub-empty">还没有本插件技能。
                <button className="btn tiny" data-skill-empty-add onClick={() => actions.openSkillAdd()}>添加技能</button>
              </div>
        ) : null}>
        {list.map((sk) => {
          const active = selected === sk.name && !selectedDsh
          const checked = state.skillSel.indexOf(sk.name) >= 0
          const on = selectors.effSkillEnabled(state, sk.name)
          return (
            <ResourceRow key={sk.name} active={active}
              ariaLabel={'查看技能 ' + sk.label}
              data={{ skillitem: '', name: sk.name }}
              onClick={() => openPlugin(sk.name)}>
              <input type="checkbox" className="skill-check" data-skcheck checked={checked}
                aria-label={'选择 ' + sk.name} onClick={(e) => e.stopPropagation()}
                onChange={() => actions.toggleSkillCheck(sk.name)} />
              <span className={'dot ' + (on ? 'on' : 'off')}></span>
              <span className="i-main"><span className="i-name">{sk.label} <span className="muted">/ {sk.name}</span></span>
                <span className="i-meta">{sk.desc} · {selectors.formatKB(sk.bytes)} KB</span></span>
              <span className="i-tail">
                {selectors.isDshShadowed(state, sk.name) && (
                  <span className="tag" data-sk-shadow title="本插件定义遮蔽注册表同名技能；该 DSH 条目仍可单独查看">遮蔽同名 DSH</span>
                )}
                {sk.bundled && <span className="tag">插件</span>}
                {sk.copiedFrom && (
                  <span className="tag" data-skill-copied-from
                    title={'复制自 ' + (sk.copiedFrom.from === 'global' ? '全局' : '工作区') + ' DSH 技能 ' + sk.copiedFrom.name + '（' + copiedAtLabel(sk.copiedFrom.at) + '）；副本不跟随上游更新'}>
                    复制自{sk.copiedFrom.from === 'global' ? '全局' : '工作区'} · {copiedAtLabel(sk.copiedFrom.at)}
                  </span>
                )}
                <ScopeTag scope={sk.scope} />
                <GroupStatus kind="skill" name={sk.name} />
              </span>
            </ResourceRow>
          )
        })}
      </ResourceGroup>

      <ResourceGroup groupId="skill:dsh" title="DSH 技能" count={dsh.length}
        data={{ dshsel: String(state.dshSel.length) }}
        open={groupOpen('skill:dsh')} onToggle={() => toggle('skill:dsh')}>
        {catalog.result?.restricted && <div className="note" data-dsh-restricted>当前工作区未受信任，只显示全局 DSH 技能。</div>}
        {catalog.status === 'loading' && (
          <div className="sub-empty">正在读取 DSH 技能注册表…
            <button className="btn tiny" data-dshretry disabled>重试</button>
          </div>
        )}
        {catalog.status === 'error' && (
          <div className="sub-empty" data-dsh-error>
            DSH 技能读取失败：{catalog.error || '未知错误'}
            <button className="btn tiny" data-dshretry onClick={() => actions.loadDshSkills()}>重试</button>
          </div>
        )}
        {dshGroups.map((group) => (
          <ResourceGroup key={'dshgroup:' + group.key} groupId={'dsh:' + group.key} title={group.label}
            count={group.skills.length} nested
            open={groupOpen('dsh:' + group.key)} onToggle={() => toggle('dsh:' + group.key)}
            data={{ dshgroup: group.key }}>
            {group.skills.map((sk) => {
              const active = selected === sk.name && selectedDsh
              return (
                <ResourceRow key={'dsh:' + sk.name} active={active}
                  ariaLabel={'查看 DSH 技能 ' + sk.name}
                  data={{ dshitem: '', name: sk.name }}
                  onClick={() => openDsh(sk.name)}>
                  <input type="checkbox" className="skill-check" data-dshcheck checked={state.dshSel.includes(sk.name)}
                    aria-label={'选择 DSH 技能 ' + sk.name} onClick={(e) => e.stopPropagation()}
                    onChange={() => actions.toggleDshCheck(sk.name)} />
                  <span className={sk.disabled ? 'dot off' : 'dot on'}></span>
                  <span className="i-main"><span className="i-name">{sk.name}</span>
                    <span className="i-meta">{sk.description || '无描述'}</span></span>
                  <span className="i-tail">
                    {selectors.isDshShadowed(state, sk.name) && (
                      <span className="tag off" data-dsh-shadowed title="本插件同名技能优先；注册表条目仍保留，可单独查看">被插件遮蔽</span>
                    )}
                    {sk.disabled && <span className="tag" title="当前作用域策略已停用">已停用</span>}
                    {sk.origin === 'workspace' && <span className="tag">工作区</span>}
                    {sk.model && !sk.user && <span className="tag" title="不向用户暴露">仅模型</span>}
                    {!sk.model && sk.user && <span className="tag" title="模型不可调用">仅用户</span>}
                    {!sk.model && !sk.user && (
                      <span className="tag" title="模型不会自动调用，用户命令也不可用；只能人工管理技能源">仅人工</span>
                    )}
                  </span>
                </ResourceRow>
              )
            })}
          </ResourceGroup>
        ))}
        {catalog.status === 'ready' && dsh.length === 0 && <div className="sub-empty">{searching ? '没有匹配的 DSH 技能' : '还没有 DSH 技能'}</div>}
      </ResourceGroup>
    </ResourceList>
  )
}

function McpList() {
  const { state, actions, selectors } = useAppViewModel()
  const list = selectors.filteredServers(state)
  const selected = state.selected.mcp?.kind === 'mcp' ? state.selected.mcp.name : null
  const { isOpen, toggle } = useResourceGroups('mcp')
  const searching = (state.q.mcp || '').trim().length > 0
  const open = (id: string) => isOpen(id, searching)
  const global = list.filter((srv) => srv.scope === 'global')
  const workspace = list.filter((srv) => srv.scope === 'workspace')

  const rows = (servers: typeof list) => servers.map((srv) => {
    const active = selected === srv.name
    const on = srv.status === 'connected' && selectors.effServerEnabled(state, srv.name)
    const enabledCount = srv.tools.filter((t) => selectors.effToolOn(state, srv.name, t.name)).length
    return (
      <ResourceRow key={srv.name} active={active}
        ariaLabel={'查看 MCP 服务器 ' + srv.label}
        data={{ mcpitem: '', name: srv.name }}
        onClick={() => actions.selectResource({ kind: 'mcp', name: srv.name })}>
        <span className={'dot ' + (on ? 'on' : srv.status === 'disconnected' ? 'off' : 'bad')}></span>
        <span className="i-main"><span className="i-name">{srv.label} <span className="muted">/ {srv.name}</span></span>
          <span className="i-meta">{srv.status === 'connected' ? (enabledCount + '/' + srv.tools.length + ' 工具') : '未连接'} · {srv.transport}</span></span>
        <span className="i-tail">
          <ScopeTag scope={srv.scope} />
          <GroupStatus kind="mcp" name={srv.name} />
        </span>
      </ResourceRow>
    )
  })

  return (
    <ResourceList
      search={{
        id: 'mcpSearch',
        value: state.q.mcp || '',
        onChange: (value) => actions.setQuery('mcp', value),
        placeholder: '搜索服务器…',
        title: '在当前作用域可见的全部 MCP 服务器中搜索，跨切换标签保留',
        ariaLabel: '搜索 MCP 服务器',
      }}
      actions={
        <>
          <button className="btn small" data-mcptool="add" onClick={() => actions.openServerForm(null, true)}>+ 添加</button>
          <button className="btn small" data-mcptool="refresh" onClick={() => actions.refreshServers()}>刷新状态</button>
        </>
      }
    >
      {list.length === 0 && <div className="sub-empty">{searching ? '没有匹配的服务器' : '还没有 MCP 服务器'}</div>}
      {global.length > 0 && (
        <ResourceGroup groupId="mcp:global" title="全局" count={global.length}
          open={open('mcp:global')} onToggle={() => toggle('mcp:global')}>
          {rows(global)}
        </ResourceGroup>
      )}
      {workspace.length > 0 && (
        <ResourceGroup groupId="mcp:workspace" title="工作区" count={workspace.length}
          open={open('mcp:workspace')} onToggle={() => toggle('mcp:workspace')}>
          {rows(workspace)}
        </ResourceGroup>
      )}
    </ResourceList>
  )
}

export default function ItemList() {
  const { state, actions, selectors } = useAppViewModel()
  const catalog = selectors.promptCatalog(state)
  const label = state.tab === 'prompt' ? '提示词' : state.tab === 'skill' ? '技能' : state.tab === 'mcp' ? 'MCP' : '配置集与生效'
  const count = state.tab === 'prompt'
    ? catalog.sections.length + catalog.contexts.length + catalog.tools.length + selectors.customsOf(state.customs, state.scope, state.meta).length
    : state.tab === 'skill'
      ? selectors.visibleSkills(state).length + selectors.visibleDshSkills(state).length
      : state.tab === 'mcp'
        ? selectors.visibleServers(state).length
        : selectors.groupsOf(state.groups, state.scope, state.meta).length
  const restricted = selectors.isRestricted(state)
  return (
    <>
      <div className="col-head" title={state.tab === 'prompt' ? catalog.sections.length + ' 段 / ' + catalog.contexts.length + ' 上下文 / ' + catalog.tools.length + ' 工具' : undefined}>
        {selectors.scopeCrumb(state.scope, state.meta)} · {label} <span className="count">{count}</span>
      </div>
      {restricted && (
        <div className="note trust-banner" data-restricted>
          <div><b>受限模式</b>：工作区配置尚未加载。信任后才会读取该工作区的配置集、技能与 MCP 定义。</div>
          <button className="btn small" data-trust-banner onClick={() => {
            const ws = (state.meta.workspaces || []).find((w) => w.id === state.scope.id)
            if (ws) actions.openModal({ type: 'workspaceTrust', wsId: ws.id })
          }}>信任并加载</button>
        </div>
      )}
      {state.tab !== 'manage' && <ActiveGroupBar />}
      {state.tab === 'prompt' ? <PromptList /> : state.tab === 'skill' ? <SkillList /> : state.tab === 'mcp' ? <McpList /> : <ManageList />}
    </>
  )
}
