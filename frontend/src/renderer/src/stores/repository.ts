import { create } from 'zustand'
import type { RepositorySnapshot } from '../../../shared/types'
import { errorMessage, rpc } from '../api'
import { closeTerminalsOf } from '../features/repository/terminalSessions'
import { useGraphs } from '../features/workspaces/graphs'
import { useUi } from './ui'

const TABS_KEY = 'arbor-tabs'

export interface SelectedFile {
  path: string
  staged: boolean
  untracked: boolean
}

export type CenterView = { kind: 'graph' } | { kind: 'diff' } | { kind: 'conflict'; path: string } | { kind: 'blame'; path: string } | { kind: 'history'; path: string }

export type BottomPanel = 'terminal' | 'reflog' | null

export interface RunLabels {
  busy: string
  /** The toast on success; leave it out when the caller shows its own. */
  done?: string
}

const EMPTY_SNAPSHOT: RepositorySnapshot = {
  rows: [],
  status: { head: null, oid: null, upstream: null, ahead: 0, behind: 0, entries: [] },
  branches: [],
  tags: [],
  remotes: [],
  stashes: [],
  worktrees: [],
  submodules: [],
  operation: null
}

function readSavedTabs(): { tabs: string[]; repo: string | null } {
  try {
    const saved = JSON.parse(localStorage.getItem(TABS_KEY) ?? '{}')
    return { tabs: Array.isArray(saved.tabs) ? saved.tabs : [], repo: saved.repo ?? null }
  } catch {
    return { tabs: [], repo: null }
  }
}

function saveTabs(tabs: string[], repo: string | null): void {
  try {
    localStorage.setItem(TABS_KEY, JSON.stringify({ tabs, repo }))
  } catch {
    // Tabs simply will not be restored.
  }
}

interface RepositoryState {
  tabs: string[]
  repo: string | null
  snapshot: RepositorySnapshot
  selectedHash: string | null
  selectedFile: SelectedFile | null
  view: CenterView
  bottom: BottomPanel
  busy: boolean
  activity: string | null
  restore: (initial: string | null) => Promise<void>
  open: (path: string) => Promise<void>
  activate: (repo: string | null) => Promise<void>
  closeTab: (repo: string) => Promise<void>
  refresh: () => Promise<void>
  run: (work: (repo: string) => Promise<unknown>, labels?: RunLabels) => Promise<boolean>
  showGraph: () => void
  toggleBottom: (panel: Exclude<BottomPanel, null>) => void
  patch: (partial: Partial<RepositoryState>) => void
}

export const useRepository = create<RepositoryState>((set, get) => ({
  tabs: [],
  repo: null,
  snapshot: EMPTY_SNAPSHOT,
  selectedHash: null,
  selectedFile: null,
  view: { kind: 'graph' },
  bottom: null,
  busy: false,
  activity: null,

  restore: async (initial) => {
    const saved = readSavedTabs()
    const opened = await Promise.all(saved.tabs.map((path) => rpc<string>('OpenRepository', { path }).catch(() => null)))
    const tabs = [...new Set(opened.filter((path): path is string => path !== null))]
    set({ tabs })
    if (initial) await get().open(initial)
    else if (saved.repo && tabs.includes(saved.repo)) await get().activate(saved.repo)
  },

  open: async (path) => {
    try {
      const repo = await rpc<string>('OpenRepository', { path })
      if (!get().tabs.includes(repo)) set({ tabs: [...get().tabs, repo] })
      await get().activate(repo)
    } catch (error) {
      useUi.getState().showError(errorMessage(error))
    }
  },

  activate: async (repo) => {
    set({ repo, snapshot: EMPTY_SNAPSHOT, selectedHash: null, selectedFile: null, view: { kind: 'graph' } })
    saveTabs(get().tabs, repo)
    await get().refresh()
  },

  closeTab: async (repo) => {
    closeTerminalsOf(repo)
    const tabs = get().tabs.filter((tab) => tab !== repo)
    set({ tabs })
    if (get().repo === repo) await get().activate(tabs[tabs.length - 1] ?? null)
    else saveTabs(tabs, get().repo)
  },

  refresh: async () => {
    const repo = get().repo
    if (!repo) return
    try {
      const snapshot = await rpc<RepositorySnapshot>('GetRepositorySnapshot', { repo })
      if (get().repo === repo) set({ snapshot })
    } catch (error) {
      useUi.getState().showError(errorMessage(error))
    }
  },

  run: async (work, labels) => {
    const repo = get().repo
    if (!repo) return false
    const ui = useUi.getState()
    set({ busy: true, activity: labels?.busy ?? null })
    ui.showError(null)
    let failure: string | null = null
    try {
      await work(repo)
    } catch (error) {
      failure = errorMessage(error)
    }
    await get().refresh()
    set({ busy: false, activity: null })
    void useGraphs.getState().rebuildStale([repo])
    // A conflict stops the operation by design; the banner explains it better than an error.
    if (failure && !get().snapshot.operation) ui.showError(failure)
    if (!failure && labels?.done) ui.notify(labels.done)
    return failure === null
  },

  showGraph: () => set({ view: { kind: 'graph' }, selectedFile: null }),
  toggleBottom: (panel) => set({ bottom: get().bottom === panel ? null : panel }),
  patch: (partial) => set(partial)
}))
