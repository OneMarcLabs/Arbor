import { create } from 'zustand'
import { api, errorMessage, rpc } from '../../api'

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

const cancelKey = (workspaceId: string) => `graphs:${workspaceId}`

interface GraphsStore {
  /** The workspace whose dialog is open. */
  shown: boolean
  /** The workspace a build is running for; it goes on while the dialog is closed. */
  building: string | null
  result: { workspaceId: string; outcome: GraphBuildResult } | null
  failure: string | null
  show: () => void
  close: () => void
  build: (workspaceId: string, rebuild: boolean) => Promise<void>
  stop: () => void
}

export const useGraphs = create<GraphsStore>((set, get) => ({
  shown: false,
  building: null,
  result: null,
  failure: null,
  show: () => set({ shown: true }),
  close: () => set({ shown: false }),
  build: async (workspaceId, rebuild) => {
    if (get().building) return
    set({ building: workspaceId, result: null, failure: null })
    try {
      const outcome = await rpc<GraphBuildResult>('BuildWorkspaceGraphs', { workspaceId, rebuild }, cancelKey(workspaceId))
      set({ result: { workspaceId, outcome } })
    } catch (error) {
      // Stopping is the user's doing, not a failure to report.
      const message = errorMessage(error)
      if (!/cancel/i.test(message)) set({ failure: message })
    } finally {
      set({ building: null })
    }
  },
  stop: () => {
    const building = get().building
    if (building) api.cancel(cancelKey(building))
  },
}))
