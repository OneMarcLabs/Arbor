import { create } from 'zustand'
import type { BatchAction, BatchItemResult, BatchItemState, BatchPlanItem, BatchProgress, RepoOverview, Workspace } from '../../../shared/types'
import { api, errorMessage, rpc } from '../api'
import { collapseAll, type RepoFilter, type RepoSort } from '../features/workspaces/listing'
import { useGraphs } from '../features/workspaces/graphs'
import { useUi } from './ui'

const PROGRESS_FLUSH_MS = 150

/** How a finished batch names itself in the toast and the status bar. */
export const ACTION_NAMES: Record<BatchAction, string> = {
  fetch: 'Fetch',
  pull: 'Pull',
  push: 'Push',
  'switch-branch': 'Switch branch',
  'create-branch': 'New branch',
  stash: 'Stash',
  'stash-pop': 'Pop stash'
}

export interface BatchRun {
  id: string
  action: BatchAction
  branch: string | null
  plan: BatchPlanItem[]
  phase: 'preview' | 'running' | 'done'
  /** Running out of sight; the status bar brings it back. */
  hidden: boolean
  items: Record<string, { state: BatchItemState; message: string | null }>
}

interface WorkspacesState {
  workspaces: Workspace[]
  activeId: string | null
  overviews: Record<string, RepoOverview>
  selected: string[]
  batch: BatchRun | null
  search: string
  filter: RepoFilter
  sort: RepoSort
  collapsed: string[]
  load: () => Promise<void>
  select: (id: string) => Promise<void>
  mutate: (useCase: string, input: object) => Promise<void>
  refreshOverviews: () => Promise<void>
  setSelected: (paths: string[]) => void
  setSearch: (search: string) => void
  setFilter: (filter: RepoFilter) => void
  setSort: (sort: RepoSort) => void
  toggleCollapsed: (groupId: string) => void
  /** Collapses or expands every group of the active workspace. */
  setAllCollapsed: (collapse: boolean) => void
  /** Plans a batch for the given repositories, or for the selection when none are given. */
  previewBatch: (action: BatchAction, branch: string | null, repos?: string[]) => Promise<void>
  runBatch: () => Promise<void>
  cancelBatch: () => void
  closeBatch: () => void
  hideBatch: () => void
  showBatch: () => void
}

export function allRepositories(workspace: Workspace | undefined): string[] {
  return workspace?.groups.flatMap((group) => group.repositories) ?? []
}

export const useWorkspaces = create<WorkspacesState>((set, get) => {
  const fail = (error: unknown) => useUi.getState().showError(errorMessage(error))
  const active = () => get().workspaces.find((workspace) => workspace.id === get().activeId)

  // Progress arrives once or twice per repository; rendering each event would dominate a large batch.
  let pendingProgress: BatchProgress[] = []
  let flushTimer: ReturnType<typeof setTimeout> | null = null
  let refreshingOverviews = false

  const clearPendingProgress = () => {
    pendingProgress = []
    if (flushTimer !== null) clearTimeout(flushTimer)
    flushTimer = null
  }

  const flushProgress = () => {
    const events = pendingProgress
    clearPendingProgress()
    const batch = get().batch
    if (!batch) return
    const items = { ...batch.items }
    for (const event of events) {
      if (event.batchId === batch.id) items[event.repo] = { state: event.state, message: event.message }
    }
    set({ batch: { ...batch, items } })
  }

  api.onBatchProgress((payload) => {
    pendingProgress.push(payload as BatchProgress)
    flushTimer ??= setTimeout(flushProgress, PROGRESS_FLUSH_MS)
  })

  return {
    workspaces: [],
    activeId: null,
    overviews: {},
    selected: [],
    batch: null,
    search: '',
    filter: 'all',
    sort: 'name',
    collapsed: [],

    load: async () => {
      try {
        const workspaces = await rpc<Workspace[]>('ListWorkspaces')
        const activeId = workspaces.some((workspace) => workspace.id === get().activeId) ? get().activeId : (workspaces[0]?.id ?? null)
        set({ workspaces, activeId })
        await get().refreshOverviews()
      } catch (error) {
        fail(error)
      }
    },

    select: async (id) => {
      set({ activeId: id, selected: [] })
      await get().refreshOverviews()
    },

    mutate: async (useCase, input) => {
      try {
        await rpc(useCase, input)
        await get().load()
        const known = allRepositories(active())
        set({ selected: get().selected.filter((path) => known.includes(path)) })
      } catch (error) {
        fail(error)
      }
    },

    refreshOverviews: async () => {
      if (refreshingOverviews) return
      refreshingOverviews = true
      const repos = allRepositories(active())
      try {
        const list = await rpc<RepoOverview[]>('GetRepositoryOverviews', { repos })
        set({ overviews: Object.fromEntries(list.map((item) => [item.path, item])) })
      } catch (error) {
        fail(error)
      } finally {
        refreshingOverviews = false
      }
    },

    setSelected: (selected) => set({ selected }),

    // A batch must never touch repositories the current filter is hiding.
    setSearch: (search) => set({ search, selected: [] }),
    setFilter: (filter) => set({ filter, selected: [] }),
    setSort: (sort) => set({ sort }),
    toggleCollapsed: (groupId) => {
      const collapsed = get().collapsed
      set({ collapsed: collapsed.includes(groupId) ? collapsed.filter((id) => id !== groupId) : [...collapsed, groupId] })
    },

    setAllCollapsed: (collapse) => {
      const active = get().workspaces.find((workspace) => workspace.id === get().activeId)
      if (active) set({ collapsed: collapseAll(get().collapsed, active.groups.map((group) => group.id), collapse) })
    },

    previewBatch: async (action, branch, repos) => {
      try {
        const plan = await rpc<BatchPlanItem[]>('PreviewBatch', { repos: repos ?? get().selected, action, branch })
        set({ batch: { id: crypto.randomUUID(), action, branch, plan, phase: 'preview', hidden: false, items: {} } })
      } catch (error) {
        fail(error)
      }
    },

    runBatch: async () => {
      const batch = get().batch
      if (!batch) return
      set({ batch: { ...batch, phase: 'running' } })
      try {
        const repos = batch.plan.filter((item) => item.run).map((item) => item.repo)
        const results = await rpc<BatchItemResult[]>('RunBatch', { batchId: batch.id, repos, action: batch.action, branch: batch.branch }, batch.id)
        // The final result replaces any progress still waiting to be drawn.
        clearPendingProgress()
        const current = get().batch
        const count = (state: BatchItemState) => results.filter((item) => item.state === state).length
        const skipped = count('skipped') + batch.plan.length - repos.length
        const summary = `${ACTION_NAMES[batch.action]}: ${count('succeeded')} succeeded, ${count('failed')} failed, ${skipped} skipped${count('cancelled') ? `, ${count('cancelled')} cancelled` : ''}.`
        if (current?.id === batch.id) {
          // A clean run has nothing to read, so it closes itself; failures and stops bring it back.
          const clean = count('failed') === 0 && count('cancelled') === 0
          set({ batch: clean ? null : { ...current, phase: 'done', hidden: false, items: Object.fromEntries(results.map((item) => [item.repo, { state: item.state, message: item.message }])) } })
        }
        useUi.getState().notify(summary)
        void useGraphs.getState().rebuildStale(results.filter((item) => item.state === 'succeeded').map((item) => item.repo))
      } catch (error) {
        fail(error)
        const current = get().batch
        if (current?.id === batch.id) set({ batch: { ...current, phase: 'done', hidden: false } })
      }
      await get().refreshOverviews()
    },

    cancelBatch: () => {
      const batch = get().batch
      if (batch) api.cancel(batch.id)
    },

    closeBatch: () => set({ batch: null }),

    hideBatch: () => {
      const batch = get().batch
      if (batch?.phase === 'running') set({ batch: { ...batch, hidden: true } })
    },

    showBatch: () => {
      const batch = get().batch
      if (batch?.hidden) set({ batch: { ...batch, hidden: false } })
    }
  }
})
