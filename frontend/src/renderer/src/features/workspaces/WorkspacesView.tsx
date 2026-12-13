import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import type { BatchAction, FoundRepository, RepoOverview, Workspace } from '../../../../shared/types'
import { api, errorMessage, rpc } from '../../api'
import { Icon, type IconName } from '../../components/Icon'
import { openMenu } from '../../components/Overlays'
import { Splitter, usePersistedSize } from '../../components/Splitter'
import { VirtualList } from '../../components/VirtualList'
import { useRepository } from '../../stores/repository'
import { useUi, type MenuItem } from '../../stores/ui'
import { allRepositories, useWorkspaces } from '../../stores/workspaces'
import { fileManagerLabel, openInEditor, openOnWeb, showInFileManager } from '../repository/actions'
import { DependenciesDialog } from './DependenciesDialog'
import { useDependencies } from './dependencies'
import { GraphsDialog } from './GraphsDialog'
import { ImpactDialog } from './ImpactDialog'
import { useImpact } from './impact'
import { useGraphs } from './graphs'
import { ImportDialog, type Imported, type ImportRequest } from './ImportDialog'
import { notInWorkspace } from './importing'
import { RulesDialog } from './RulesDialog'
import { buildListing, countByFilter, moveFocus, parentGroupIndex, parentOf, repositoriesBetween, type ListItem, type RepoFilter, type RepoSort } from './listing'

const ROW_HEIGHT = 44

const BATCH_BUTTONS: { action: BatchAction; label: string; icon: IconName }[] = [
  { action: 'fetch', label: 'Fetch', icon: 'fetch' },
  { action: 'pull', label: 'Pull', icon: 'pull' },
  { action: 'push', label: 'Push', icon: 'push' },
  { action: 'switch-branch', label: 'Switch branch', icon: 'branch' },
  { action: 'create-branch', label: 'New branch', icon: 'plus' },
  { action: 'stash', label: 'Stash', icon: 'stash' },
  { action: 'stash-pop', label: 'Pop', icon: 'pop' }
]

const FILTERS: { filter: RepoFilter; label: string }[] = [
  { filter: 'all', label: 'All' },
  { filter: 'changes', label: 'Changes' },
  { filter: 'behind', label: 'Behind' },
  { filter: 'ahead', label: 'Ahead' },
  { filter: 'no-upstream', label: 'No upstream' },
  { filter: 'errors', label: 'Errors' }
]

/** Asks for a branch name when the action needs one, then shows the batch preview. */
async function startBatch(action: BatchAction, repos: string[]): Promise<void> {
  const { previewBatch } = useWorkspaces.getState()
  if (action === 'switch-branch' || action === 'create-branch') {
    const target = repos.length === 1 ? (repos[0].split('/').pop() ?? repos[0]) : `${repos.length} repositories`
    const values = await useUi.getState().ask({ title: action === 'switch-branch' ? 'Switch branch' : 'New branch', message: `Applies to ${target}.`, fields: [{ name: 'branch', label: 'Branch name' }], confirmLabel: 'Preview' })
    if (values) await previewBatch(action, values.branch, repos)
  } else {
    await previewBatch(action, null, repos)
  }
}

/**
 * The context menu of a repository row. A right click on a row that belongs to a multiple
 * selection acts on the whole selection; on any other row it acts on that repository alone.
 */
function repoMenu(workspace: Workspace, path: string, selected: string[], batchRunning: boolean): MenuItem[] {
  const { mutate } = useWorkspaces.getState()
  const targets = selected.length > 1 && selected.includes(path) ? selected : [path]
  const single = targets.length === 1
  const noun = single ? '' : ` ${targets.length} repositories`
  const homes = new Set(workspace.groups.filter((group) => group.repositories.some((item) => targets.includes(item))).map((group) => group.id))
  const groups = workspace.groups.filter((group) => !(homes.size === 1 && homes.has(group.id)))

  const items: MenuItem[] = []
  if (single) {
    items.push(
      { label: 'Open', run: () => void useRepository.getState().open(path) },
      { label: 'Open in VS Code', run: () => openInEditor(path) },
      { label: fileManagerLabel, run: () => showInFileManager(path) },
      { label: 'Open in GitLab', run: () => openOnWeb(path) },
      { label: 'Copy path', run: () => void api.copy(path) },
      { label: 'Related repositories...', run: () => useDependencies.getState().show(path) }
    )
    // A graph that exists can be looked at; one that is missing or stale can be built.
    const graph = useGraphs.getState().states[path]
    if (graph === 'current' || graph === 'stale') {
      items.push({ label: 'View code graph', run: () => void useGraphs.getState().view(workspace.id, path) }, { label: 'What a change affects...', run: () => useImpact.getState().show(path) })
    }
    // Before the states are read the build is offered too: it leaves a current graph alone.
    if (graph !== 'current' && graph !== 'unavailable') items.push({ label: graph === 'stale' ? 'Rebuild code graph' : 'Build code graph', run: () => void useGraphs.getState().build(workspace.id, false, [path]) })
  }
  BATCH_BUTTONS.forEach((button, index) =>
    items.push({ label: `${button.label}${noun}${button.action.endsWith('branch') ? '...' : ''}`, separated: index === 0 && single, disabled: batchRunning, run: () => void startBatch(button.action, targets) })
  )
  items.push(
    {
      label: single ? 'Move to group' : `Move${noun} to group`,
      separated: true,
      disabled: groups.length === 0,
      submenu: groups.map((group) => ({ label: group.name, run: () => void mutate('MoveRepositories', { workspaceId: workspace.id, paths: targets, groupId: group.id }) }))
    },
    { label: single ? 'Remove from workspace' : `Remove${noun} from workspace`, danger: true, run: () => void mutate('RemoveRepositories', { workspaceId: workspace.id, paths: targets }) }
  )
  return items
}

function toggleRepoSelection(path: string): void {
  const { selected, setSelected } = useWorkspaces.getState()
  setSelected(selected.includes(path) ? selected.filter((item) => item !== path) : [...selected, path])
}

function toggleGroupSelection(matching: string[]): void {
  const { selected, setSelected } = useWorkspaces.getState()
  const chosen = new Set(selected)
  const allSelected = matching.length > 0 && matching.every((path) => chosen.has(path))
  const inGroup = new Set(matching)
  const others = selected.filter((path) => !inGroup.has(path))
  setSelected(allSelected ? others : [...others, ...matching])
}

// Clicks on the row's own controls run their action instead of the row's.
const isControl = (event: MouseEvent) => (event.target as HTMLElement).closest('button, input') !== null

interface RowProps {
  id: string
  focused: boolean
  /**
   * Moves keyboard focus to this row. With extend, selects the range from the
   * anchor to this row instead and returns true, so the row skips its own action.
   */
  onPick: (extend: boolean) => boolean
}

function RepoRow({ workspace, path, id, focused, onPick }: { workspace: Workspace; path: string } & RowProps) {
  const overview: RepoOverview | undefined = useWorkspaces((s) => s.overviews[path])
  const selected = useWorkspaces((s) => s.selected.includes(path))
  const open = useRepository((s) => s.open)
  const graph = useGraphs((s) => s.states[path])
  const name = path.split('/').pop()

  return (
    <div
      id={id}
      role="treeitem"
      aria-level={2}
      aria-selected={selected}
      className={`repo-row ${selected ? 'selected' : ''} ${focused ? 'focused' : ''}`}
      onClick={(event) => {
        if (!onPick(event.shiftKey) && !isControl(event)) toggleRepoSelection(path)
      }}
      onDoubleClick={(event) => {
        if (!isControl(event)) void open(path)
      }}
      onContextMenu={(event) => {
        onPick(false)
        const { selected: chosen, batch } = useWorkspaces.getState()
        openMenu(event, repoMenu(workspace, path, chosen, batch?.phase === 'running'))
      }}
    >
      <input
        type="checkbox"
        tabIndex={-1}
        checked={selected}
        // React reports a checkbox change even when the click is prevented, so the
        // toggle happens here and Shift+click is left to the row as a range selection.
        onChange={() => {}}
        onClick={(event) => {
          if (!event.shiftKey) toggleRepoSelection(path)
        }}
        aria-label={`Select ${name}`}
      />
      <span className="repo-title" title={path}>
        <span className="repo-name">
          {name}
          {/* A dot with no text of its own: a code graph exists, and whether it is behind the commit checked out. */}
          {(graph === 'current' || graph === 'stale') && (
            <span className={`graph-mark ${graph}`} role="img" aria-label={graph === 'stale' ? 'Code graph is stale' : 'Code graph is current'} title={graph === 'stale' ? 'The code graph is older than the commit checked out' : 'Has a code graph'} />
          )}
        </span>
        {/* The folder the repository is in; the tooltip has the full path when it is cut. */}
        <span className="repo-path">{parentOf(path)}</span>
      </span>
      {overview?.error ? (
        <span className="repo-error" title={overview.error}>{overview.error}</span>
      ) : (
        <>
          <span className={`chip branch-chip ${overview?.branch ? '' : 'chip-detached'}`} title={overview?.branch ?? overview?.detachedAt ?? undefined}>{overview?.branch ?? overview?.detachedAt ?? '...'}</span>
          <span className="sync">
            {overview?.upstream ? (
              <>
                <span className={overview.ahead ? 'ahead' : 'zero'}>↑{overview.ahead}</span>
                <span className={overview.behind ? 'behind' : 'zero'}>↓{overview.behind}</span>
              </>
            ) : (
              <span className="zero">no upstream</span>
            )}
          </span>
          <span className="badges">
            {!!overview?.staged && <span className="badge staged" title="Staged">{overview.staged}</span>}
            {!!overview?.unstaged && <span className="badge unstaged" title="Modified">{overview.unstaged}</span>}
            {!!overview?.untracked && <span className="badge untracked" title="Untracked">{overview.untracked}</span>}
            {!!overview?.conflicted && <span className="badge conflicted" title="Conflicted">{overview.conflicted}</span>}
            {overview?.operation && <span className="badge conflicted">{overview.operation}</span>}
          </span>
        </>
      )}
      <span className="row-actions">
        <button tabIndex={-1} title="Open repository" aria-label={`Open ${name}`} onClick={() => void open(path)}><Icon name="folder" /></button>
        <button tabIndex={-1} title="Open in VS Code" aria-label={`Open ${name} in VS Code`} onClick={() => openInEditor(path)}><Icon name="code" /></button>
        <button tabIndex={-1} title={fileManagerLabel} aria-label={`${fileManagerLabel}: ${name}`} onClick={() => showInFileManager(path)}><Icon name="reveal" /></button>
        <button tabIndex={-1} title="Open in GitLab" aria-label={`Open ${name} in GitLab`} onClick={() => openOnWeb(path)}><Icon name="globe" /></button>
      </span>
    </div>
  )
}

function GroupHeader({ workspace, item, id, focused, onPick }: { workspace: Workspace; item: Extract<ListItem, { kind: 'group' }> } & RowProps) {
  const { group, matching, collapsed } = item
  const selected = useWorkspaces((s) => s.selected)
  const { mutate, toggleCollapsed } = useWorkspaces.getState()
  const { ask, confirm } = useUi.getState()
  const chosen = new Set(selected)
  const allSelected = matching.length > 0 && matching.every((path) => chosen.has(path))

  const menu = [
    {
      label: 'Rename group',
      run: async () => {
        const values = await ask({ title: 'Rename group', fields: [{ name: 'name', label: 'Name', initial: group.name }], confirmLabel: 'Rename' })
        if (values) await mutate('RenameGroup', { workspaceId: workspace.id, groupId: group.id, name: values.name })
      }
    },
    {
      label: 'Build code graphs',
      disabled: group.repositories.length === 0,
      run: () => void useGraphs.getState().build(workspace.id, false, group.repositories)
    },
    {
      label: 'Remove group',
      danger: true,
      run: async () => {
        if (await confirm('Remove group', `Remove ${group.name} from this workspace? Repositories stay on disk.`, 'Remove')) await mutate('RemoveGroup', { workspaceId: workspace.id, groupId: group.id })
      }
    }
  ]

  return (
    <div
      id={id}
      role="treeitem"
      aria-level={1}
      aria-expanded={!collapsed}
      aria-selected={allSelected}
      className={`group-header ${focused ? 'focused' : ''}`}
      onClick={(event) => {
        if (!onPick(event.shiftKey) && !isControl(event)) toggleCollapsed(group.id)
      }}
      onContextMenu={(event) => {
        onPick(false)
        openMenu(event, menu)
      }}
    >
      <button tabIndex={-1} className={`group-toggle ${collapsed ? '' : 'open'}`} aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${group.name}`} aria-expanded={!collapsed} onClick={() => toggleCollapsed(group.id)}>
        <Icon name="chevron" size={12} />
      </button>
      <input type="checkbox" tabIndex={-1} checked={allSelected} onChange={() => toggleGroupSelection(matching)} disabled={matching.length === 0} aria-label={`Select all in ${group.name}`} />
      <h3>{group.name} <span className="count">{matching.length}</span></h3>
    </div>
  )
}

function itemKey(item: ListItem): string {
  if (item.kind === 'group') return `group:${item.group.id}`
  return item.kind === 'repo' ? item.path : `empty:${item.groupId}`
}

export function WorkspacesView() {
  const { workspaces, activeId, selected, batch, overviews, search, filter, sort, collapsed, load, select, mutate, refreshOverviews, setSelected, setSearch, setFilter, setSort, toggleCollapsed, setAllCollapsed } = useWorkspaces()
  const open = useRepository((s) => s.open)
  const [focusKey, setFocusKey] = useState<string | null>(null)
  // Range selection: the anchor row, and the selection it extends (taken at the first extending move).
  const anchor = useRef<{ key: string; base: string[] | null } | null>(null)
  const { ask, confirm, showError } = useUi.getState()
  const [importRequest, setImportRequest] = useState<ImportRequest | null>(null)
  const [reveal, setReveal] = useState<string[] | null>(null)
  const [rulesFile, setRulesFile] = useState<string | null>(null)
  const [sidebarWidth, setSidebarWidth] = usePersistedSize('arbor-workspaces-width', 220, 150, 480)
  const active = workspaces.find((workspace) => workspace.id === activeId)
  const repositories = useMemo(() => allRepositories(active), [active])
  const counts = useMemo(() => countByFilter(repositories, overviews), [repositories, overviews])
  const allCollapsed = !!active && active.groups.length > 0 && active.groups.every((group) => collapsed.includes(group.id))
  const listing = useMemo(() => (active ? buildListing(active, overviews, { search, filter, sort, collapsed }) : { items: [], visible: [] }), [active, overviews, search, filter, sort, collapsed])
  const chosen = useMemo(() => new Set(selected), [selected])
  const batchRunning = batch?.phase === 'running'
  const focusIndex = focusKey === null ? -1 : listing.items.findIndex((item) => itemKey(item) === focusKey)
  const focusAt = (index: number) => {
    if (index >= 0) setFocusKey(itemKey(listing.items[index]))
  }

  // Focus without Shift: the row becomes the anchor of the next range.
  const focusAndAnchor = (index: number) => {
    if (index < 0) return
    focusAt(index)
    anchor.current = { key: itemKey(listing.items[index]), base: null }
  }

  // Focus with Shift: the selection becomes the earlier selection plus the anchor-to-row range.
  const extendTo = (index: number) => {
    if (index < 0) return
    const start = anchor.current ?? { key: itemKey(listing.items[focusIndex >= 0 ? focusIndex : index]), base: null }
    const base = start.base ?? useWorkspaces.getState().selected
    const anchorIndex = listing.items.findIndex((item) => itemKey(item) === start.key)
    anchor.current = { key: start.key, base }
    setSelected([...new Set([...base, ...repositoriesBetween(listing.items, anchorIndex >= 0 ? anchorIndex : index, index)])])
    focusAt(index)
  }

  const pick = (index: number, extend: boolean): boolean => {
    if (extend) {
      extendTo(index)
      return true
    }
    focusAndAnchor(index)
    return false
  }

  // Keyboard model of a tree view: arrows move focus, Space selects, Enter opens or expands.
  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const item = focusIndex >= 0 ? listing.items[focusIndex] : undefined
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
      case 'Home':
      case 'End':
      case 'PageDown':
      case 'PageUp':
        pick(moveFocus(listing.items, focusIndex, event.key, Math.max(1, Math.floor(event.currentTarget.clientHeight / ROW_HEIGHT) - 1)), event.shiftKey)
        break
      case ' ':
        if (event.shiftKey) extendTo(focusIndex)
        else if (item?.kind === 'repo') toggleRepoSelection(item.path)
        else if (item?.kind === 'group') toggleGroupSelection(item.matching)
        if (!event.shiftKey) focusAndAnchor(focusIndex)
        break
      case 'Enter':
        if (item?.kind === 'repo') void open(item.path)
        else if (item?.kind === 'group') toggleCollapsed(item.group.id)
        break
      case 'ArrowLeft':
        if (item?.kind === 'group' && !item.collapsed) toggleCollapsed(item.group.id)
        else if (item?.kind === 'repo') focusAndAnchor(parentGroupIndex(listing.items, focusIndex))
        break
      case 'ArrowRight':
        if (item?.kind === 'group' && item.collapsed) toggleCollapsed(item.group.id)
        else if (item?.kind === 'group' && listing.items[focusIndex + 1]?.kind === 'repo') focusAndAnchor(focusIndex + 1)
        break
      case 'Escape':
        if (selected.length === 0) return
        setSelected([])
        focusAndAnchor(focusIndex)
        break
      case 'a':
        if (!event.ctrlKey && !event.metaKey) return
        setSelected(listing.visible)
        focusAndAnchor(focusIndex)
        break
      default:
        return
    }
    event.preventDefault()
  }

  useEffect(() => {
    void load()
  }, [load])

  const createWorkspace = async () => {
    const values = await ask({ title: 'New workspace', fields: [{ name: 'name', label: 'Name' }], confirmLabel: 'Create' })
    if (!values) return
    await mutate('CreateWorkspace', { name: values.name })
    const created = useWorkspaces.getState().workspaces.at(-1)
    if (created) await select(created.id)
  }

  const importFolder = async () => {
    const root = await api.pickFolder()
    if (!root || !active) return
    try {
      const scanned = await rpc<FoundRepository[]>('ScanForRepositories', { root })
      // Only Linux tells the case of a path apart.
      const fresh = new Set(notInWorkspace(scanned.map((found) => found.path), active, api.platform !== 'linux'))
      const found = scanned.filter((item) => fresh.has(item.path))
      setImportRequest({ root, found, known: scanned.length - found.length })
    } catch (error) {
      showError(errorMessage(error))
    }
  }

  const chooseRules = async () => {
    const file = await api.pickRulesFile('Choose a workspace rules file')
    if (file) setRulesFile(file)
  }

  // What was just imported is shown: nothing hides it, it is selected and the list scrolls to it.
  const afterImport = (imported?: Imported) => {
    setImportRequest(null)
    if (!imported || imported.paths.length === 0) return
    if (search) setSearch('')
    if (filter !== 'all') setFilter('all')
    if (collapsed.includes(imported.groupId)) toggleCollapsed(imported.groupId)
    setSelected(imported.paths)
    setReveal(imported.paths)
    // When the settings ask for it, the newcomers get their code graphs at once, in the background.
    const workspaceId = activeId
    if (workspaceId) {
      void rpc<{ graphifyOnImport: boolean }>('GetSettings').then(
        (settings) => settings.graphifyOnImport && void useGraphs.getState().build(workspaceId, false, imported.paths),
        () => undefined
      )
    }
  }

  // The related repositories are shown and selected together, ready for a batch action.
  const dependencies = useDependencies((s) => s.request)
  const impactFor = useImpact((s) => s.repository)
  const graphsShown = useGraphs((s) => s.shown)
  const graphsBuilding = useGraphs((s) => s.building)
  // The markers of the list: read when a workspace is shown, and again after each build.
  useEffect(() => {
    if (activeId) void useGraphs.getState().loadStates(activeId)
  }, [activeId])
  const selectRelated = (paths: string[], focus: string) => {
    useDependencies.getState().close()
    useImpact.getState().close()
    if (!active) return
    const wanted = new Set(paths)
    const present = active.groups.flatMap((group) => group.repositories).filter((path) => wanted.has(path))
    if (search) setSearch('')
    if (filter !== 'all') setFilter('all')
    for (const group of active.groups) if (collapsed.includes(group.id) && group.repositories.some((path) => wanted.has(path))) toggleCollapsed(group.id)
    setSelected(present)
    setReveal([focus])
  }

  useEffect(() => {
    if (!reveal) return
    const last = listing.items.findLast((item) => item.kind === 'repo' && reveal.includes(item.path))
    if (!last) return
    setFocusKey(itemKey(last))
    setReveal(null)
  }, [reveal, listing])

  const addGroup = async () => {
    if (!active) return
    const values = await ask({ title: 'New group', fields: [{ name: 'name', label: 'Name' }], confirmLabel: 'Create' })
    if (values) await mutate('AddGroup', { workspaceId: active.id, name: values.name })
  }

  const workspaceMenu = (workspace: Workspace) => [
    {
      label: 'Rename',
      run: async () => {
        const values = await ask({ title: 'Rename workspace', fields: [{ name: 'name', label: 'Name', initial: workspace.name }], confirmLabel: 'Rename' })
        if (values) await mutate('RenameWorkspace', { workspaceId: workspace.id, name: values.name })
      }
    },
    {
      label: 'Delete',
      danger: true,
      run: async () => {
        if (await confirm('Delete workspace', `Delete ${workspace.name}? Repositories stay on disk.`, 'Delete')) await mutate('DeleteWorkspace', { workspaceId: workspace.id })
      }
    }
  ]

  return (
    <div className="workspaces">
      <aside className="sidebar" style={{ width: sidebarWidth }}>
        <h3>Workspaces <span className="count">{workspaces.length}</span></h3>
        <ul>
          {workspaces.map((workspace) => (
            <li key={workspace.id} className={workspace.id === activeId ? 'current' : ''} onClick={() => void select(workspace.id)} onContextMenu={(event) => openMenu(event, workspaceMenu(workspace))}>
              {workspace.name}
            </li>
          ))}
        </ul>
        <button className="link" onClick={() => void createWorkspace()}>New workspace</button>
        <button className="link" onClick={() => void chooseRules()}>Apply rules...</button>
      </aside>
      <Splitter axis="x" onDelta={(delta) => setSidebarWidth((width) => width + delta)} />
      <div className="workspace-main">
        {!active ? (
          <div className="empty">Create a workspace to group your repositories.</div>
        ) : (
          <>
            <div className="toolbar">
              <h2>{active.name}</h2>
              <span className="muted">{repositories.length} repositories</span>
              {active.rulesFile && (
                <span className="chip rules-chip" title={`Built by ${active.rulesFile}. Re-applying rebuilds this workspace.`}>
                  Rules: {active.rulesFile.split(/[\\/]/).pop()}
                </span>
              )}
              <div className="spacer" />
              {active.rulesFile && (
                <button onClick={() => setRulesFile(active.rulesFile ?? null)}><Icon name="refresh" /> Re-apply rules</button>
              )}
              <button onClick={() => useDependencies.getState().show(null)} title="How the repositories of this workspace depend on each other"><Icon name="globe" /> Dependencies</button>
              <button onClick={() => useGraphs.getState().show()} title="The code graph of each repository, built by graphify"><Icon name="code" /> Graphs{graphsBuilding === active.id ? '…' : ''}</button>
              <button onClick={() => void importFolder()}><Icon name="folder" /> Import folder</button>
              <button onClick={() => void addGroup()}><Icon name="plus" /> Group</button>
              <button onClick={() => void refreshOverviews()}><Icon name="refresh" /> Refresh</button>
            </div>
            <div className="filter-bar">
              <input className="repo-search" placeholder="Search repositories or branches" aria-label="Search repositories or branches" value={search} onChange={(event) => setSearch(event.target.value)} />
              <div className="filter-chips" role="group" aria-label="Filter repositories">
                {FILTERS.map((item) => (
                  <button key={item.filter} className={`filter-chip ${filter === item.filter ? 'on' : ''}`} aria-pressed={filter === item.filter} onClick={() => setFilter(item.filter)}>
                    {item.label} <span className="count">{counts[item.filter]}</span>
                  </button>
                ))}
              </div>
              <label className="sort">
                Sort
                <select value={sort} onChange={(event) => setSort(event.target.value as RepoSort)}>
                  <option value="name">Name</option>
                  <option value="attention">Needs attention</option>
                </select>
              </label>
              <button className={`collapse-all ${allCollapsed ? '' : 'open'}`} disabled={active.groups.length === 0} onClick={() => setAllCollapsed(!allCollapsed)}>
                <Icon name="chevron" size={14} /> {allCollapsed ? 'Expand all' : 'Collapse all'}
              </button>
            </div>
            <div className="batch-bar">
              <label>
                <input type="checkbox" checked={listing.visible.length > 0 && listing.visible.every((path) => chosen.has(path))} onChange={(event) => setSelected(event.target.checked ? listing.visible : [])} aria-label="Select all visible repositories" />
                {selected.length} selected
              </label>
              {BATCH_BUTTONS.map((button) => (
                <button key={button.action} disabled={selected.length === 0 || batchRunning} onClick={() => void startBatch(button.action, selected)}>
                  <Icon name={button.icon} /> {button.label}
                </button>
              ))}
            </div>
            {listing.items.length === 0 ? (
              <div className="empty">No repositories match this filter.</div>
            ) : (
              <VirtualList
                className="groups"
                items={listing.items}
                rowHeight={ROW_HEIGHT}
                itemKey={itemKey}
                focusIndex={focusIndex}
                hostProps={{
                  role: 'tree',
                  tabIndex: 0,
                  'aria-label': 'Repositories',
                  'aria-multiselectable': true,
                  'aria-activedescendant': focusIndex >= 0 ? `ws-item-${focusIndex}` : undefined,
                  onKeyDown: onListKeyDown,
                  // Clicking a checkbox or a row button keeps keyboard focus on the list.
                  onMouseDown: (event) => {
                    if (!isControl(event)) return
                    event.preventDefault()
                    event.currentTarget.focus({ preventScroll: true })
                  }
                }}
                renderItem={(item, index) => {
                  const row = { id: `ws-item-${index}`, focused: index === focusIndex, onPick: (extend: boolean) => pick(index, extend) }
                  if (item.kind === 'group') return <GroupHeader workspace={active} item={item} {...row} />
                  if (item.kind === 'repo') return <RepoRow workspace={active} path={item.path} {...row} />
                  return <div className="group-empty">No repositories in this group.</div>
                }}
              />
            )}
          </>
        )}
      </div>
      {rulesFile && <RulesDialog rulesFile={rulesFile} onClose={() => setRulesFile(null)} />}
      {dependencies && active && <DependenciesDialog key={dependencies.focus ?? ''} workspace={active} focus={dependencies.focus} onSelect={selectRelated} onClose={useDependencies.getState().close} />}
      {impactFor && active && <ImpactDialog key={impactFor} workspace={active} repository={impactFor} onSelect={selectRelated} onClose={useImpact.getState().close} />}
      {graphsShown && active && <GraphsDialog key={active.id} workspace={active} onClose={useGraphs.getState().close} />}
      {importRequest && active && <ImportDialog workspace={active} request={importRequest} onClose={afterImport} />}
    </div>
  )
}
