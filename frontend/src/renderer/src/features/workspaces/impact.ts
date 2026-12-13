import { create } from 'zustand'

/** Something inside the repository that depends on what was asked about. */
export interface AffectedNode {
  label: string
  relation: string
  file: string
  line: number | null
}

export interface AffectedView {
  matched: boolean
  stale: boolean
  nodes: AffectedNode[]
}

/** The repository the impact dialog is open on. */
export const useImpact = create<{ repository: string | null; show: (repository: string) => void; close: () => void }>((set) => ({
  repository: null,
  show: (repository) => set({ repository }),
  close: () => set({ repository: null }),
}))

/** The nodes of each file together, files with the most first, and the lines of a file in order. */
export function byFile(nodes: AffectedNode[]): { file: string; nodes: AffectedNode[] }[] {
  const files = new Map<string, AffectedNode[]>()
  for (const node of nodes) files.set(node.file, [...(files.get(node.file) ?? []), node])
  return [...files]
    .map(([file, found]) => ({ file, nodes: [...found].sort((a, b) => (a.line ?? 0) - (b.line ?? 0)) }))
    .sort((a, b) => b.nodes.length - a.nodes.length || a.file.localeCompare(b.file))
}
