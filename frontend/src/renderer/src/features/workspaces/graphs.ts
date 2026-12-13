import { create } from 'zustand'
import { api, errorMessage, rpc } from '../../api'
import { useUi } from '../../stores/ui'
import { repositoryName } from './dependencies'

export type GraphState = 'missing' | 'current' | 'stale' | 'unavailable'

export interface WorkspaceGraphs {
  repositories: number
  current: number
  stale: number
  missing: number
  /** Repositories with no commit to build a graph from. */
  unavailable: number
  graphs: { repository: string; state: GraphState }[]
}

export interface GraphTool {
  found: boolean
  command: string
  version: string | null
  problem: string | null
}

export interface GraphBuildResult {
  built: number
  failed: { repository: string; message: string }[]
}

/** How many graphs a build would make: the ones that are missing and the ones that are stale. */
export const pendingGraphs = (graphs: WorkspaceGraphs | null): number => (graphs ? graphs.missing + graphs.stale : 0)

/** "12 current, 3 stale, 5 missing", without the states that have none; the ones that cannot have a graph come last. */
export function graphSummary(graphs: WorkspaceGraphs): string {
  if (graphs.repositories === 0) return 'This workspace has no repositories.'
  const parts = [[graphs.current, 'current'], [graphs.stale, 'stale'], [graphs.missing, 'missing'], [graphs.unavailable, 'without a commit']] as const
  return `${parts.filter(([count]) => count > 0).map(([count, label]) => `${count} ${label}`).join(', ')} of ${graphs.repositories}`
}

/** "3 code graphs built, 1 failed.", and what it means when there was nothing to build. */
export function buildSummary(outcome: GraphBuildResult): string {
  if (outcome.built === 0 && outcome.failed.length === 0) return 'The code graphs were already up to date.'
  const built = `${outcome.built} code ${outcome.built === 1 ? 'graph' : 'graphs'} built`
  return outcome.failed.length > 0 ? `${built}, ${outcome.failed.length} failed.` : `${built}.`
}

const cancelKey = (workspaceId: string) => `graphs:${workspaceId}`

interface GraphsStore {
  /** The workspace whose dialog is open. */
  shown: boolean
  /** The workspace a build is running for; it goes on while the dialog is closed. */
  building: string | null
  result: { workspaceId: string; outcome: GraphBuildResult } | null
  /** The state of each graph of the workspace last read, by repository. */
  states: Record<string, GraphState>
  statesOf: string | null
  failure: string | null
  show: () => void
  close: () => void
  build: (workspaceId: string, rebuild: boolean, repositories?: string[]) => Promise<void>
  /** Reads the states again; quietly, since it only feeds the markers of the list. */
  loadStates: (workspaceId: string) => Promise<void>
  /** Opens the graph of a repository in a window of its own, making its page first if needed. */
  view: (workspaceId: string, repository: string) => Promise<void>
  /** After an action that may have moved these repositories: builds their stale graphs again, if the settings ask for it. */
  rebuildStale: (repositories: string[]) => Promise<void>
  stop: () => void
}

export const useGraphs = create<GraphsStore>((set, get) => ({
  shown: false,
  building: null,
  result: null,
  failure: null,
  states: {},
  statesOf: null,
  show: () => set({ shown: true }),
  close: () => set({ shown: false }),
  build: async (workspaceId, rebuild, repositories) => {
    if (get().building) return
    set({ building: workspaceId, result: null, failure: null })
    try {
      const outcome = await rpc<GraphBuildResult>('BuildWorkspaceGraphs', { workspaceId, rebuild, repositories: repositories ?? null }, cancelKey(workspaceId))
      set({ result: { workspaceId, outcome } })
      // A build started from a menu has no dialog to say how it went.
      if (!get().shown) {
        const { notify, showError } = useUi.getState()
        if (outcome.failed.length > 0) showError(`${buildSummary(outcome)} ${repositoryName(outcome.failed[0].repository)}: ${outcome.failed[0].message}`)
        else notify(buildSummary(outcome))
      }
    } catch (error) {
      // Stopping is the user's doing, not a failure to report.
      const message = errorMessage(error)
      if (/cancel/i.test(message)) return
      set({ failure: message })
      if (!get().shown) useUi.getState().showError(`The code graph was not built. ${message}`)
    } finally {
      set({ building: null })
      void get().loadStates(workspaceId)
    }
  },
  loadStates: async (workspaceId) => {
    try {
      const graphs = await rpc<WorkspaceGraphs>('GetWorkspaceGraphs', { workspaceId })
      set({ statesOf: workspaceId, states: Object.fromEntries(graphs.graphs.map((graph) => [graph.repository, graph.state])) })
    } catch {
      set({ statesOf: workspaceId, states: {} })
    }
  },
  view: async (workspaceId, repository) => {
    const { notify, showError } = useUi.getState()
    const name = repositoryName(repository)
    try {
      // Making the page takes a while the first time, and again after the graph is built anew.
      notify(`Opening the code graph of ${name}…`)
      const page = await rpc<{ file: string; stale: boolean }>('OpenRepositoryGraph', { workspaceId, repository })
      await api.openGraph(page.file, name)
      if (page.stale) notify(`The code graph of ${name} is older than the commit checked out. Build it again to bring it up to date.`)
    } catch (error) {
      showError(errorMessage(error))
    }
  },
  rebuildStale: async (repositories) => {
    if (repositories.length === 0) return
    try {
      const outcome = await rpc<GraphBuildResult>('RebuildStaleGraphs', { repositories })
      if (outcome.built === 0 && outcome.failed.length === 0) return
      // Quiet when it works: the marker in the list is the news. A failure is worth a line.
      if (outcome.failed.length > 0) useUi.getState().showError(`The code graph of ${repositoryName(outcome.failed[0].repository)} was not rebuilt. ${outcome.failed[0].message}`)
      const shown = get().statesOf
      if (shown) void get().loadStates(shown)
    } catch {
      // It was not asked for, so it does not get to interrupt.
    }
  },
  stop: () => {
    const building = get().building
    if (building) api.cancel(cancelKey(building))
  },
}))
