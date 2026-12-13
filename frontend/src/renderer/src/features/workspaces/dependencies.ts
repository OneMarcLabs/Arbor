import { create } from 'zustand'

/** Another repository, and the packages that tie it to this one. */
export interface RepositoryLink {
  repository: string
  packages: string[]
}

export interface RepositoryDependencies {
  repository: string
  dependsOn: RepositoryLink[]
  usedBy: RepositoryLink[]
}

/** How the repositories of a workspace depend on each other; related has only the ones with a link. */
export interface DependencyMap {
  repositories: number
  links: number
  related: RepositoryDependencies[]
}

/** The dialog that shows the map: for the whole workspace, or opened on one repository. */
export const useDependencies = create<{ request: { focus: string | null } | null; show: (focus: string | null) => void; close: () => void }>((set) => ({
  request: null,
  show: (focus) => set({ request: { focus } }),
  close: () => set({ request: null }),
}))

export const repositoryName = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path

/** A repository with the ones it needs and the ones that need it, each once. */
export function withRelated(entry: RepositoryDependencies): string[] {
  return [...new Set([entry.repository, ...entry.dependsOn.map((link) => link.repository), ...entry.usedBy.map((link) => link.repository)])]
}

/** The most depended-upon first, since those are the ones a change reaches furthest from; then by name. */
export function byReach(related: RepositoryDependencies[]): RepositoryDependencies[] {
  return [...related].sort((a, b) => b.usedBy.length - a.usedBy.length || b.dependsOn.length - a.dependsOn.length || repositoryName(a.repository).localeCompare(repositoryName(b.repository)))
}

/** The entries whose name or packages contain the text, whatever its case. */
export function matching(related: RepositoryDependencies[], text: string): RepositoryDependencies[] {
  const wanted = text.trim().toLowerCase()
  if (!wanted) return related
  const has = (value: string) => value.toLowerCase().includes(wanted)
  return related.filter((entry) => has(repositoryName(entry.repository)) || [...entry.dependsOn, ...entry.usedBy].some((link) => link.packages.some(has)))
}
