import type { RepoGroup, RepoOverview, Workspace } from '../../../../shared/types'

export type RepoFilter = 'all' | 'changes' | 'behind' | 'ahead' | 'errors' | 'no-upstream'
export type RepoSort = 'name' | 'attention'

export interface ListingOptions {
  search: string
  filter: RepoFilter
  sort: RepoSort
  collapsed: string[]
}

export type ListItem =
  | { kind: 'group'; group: RepoGroup; matching: string[]; collapsed: boolean }
  | { kind: 'repo'; path: string }
  | { kind: 'empty'; groupId: string }

export interface Listing {
  items: ListItem[]
  /** Repositories matching the filters in groups that are expanded. */
  visible: string[]
}

type Overviews = Record<string, RepoOverview>

const hasChanges = (item: RepoOverview) => item.staged + item.unstaged + item.untracked + item.conflicted > 0

const PREDICATES: Record<Exclude<RepoFilter, 'all'>, (item: RepoOverview) => boolean> = {
  changes: hasChanges,
  behind: (item) => item.behind > 0,
  ahead: (item) => item.ahead > 0,
  errors: (item) => item.error !== null,
  'no-upstream': (item) => item.error === null && item.upstream === null
}

export function matchesFilter(item: RepoOverview | undefined, filter: RepoFilter): boolean {
  if (filter === 'all') return true
  return item !== undefined && PREDICATES[filter](item)
}

export function countByFilter(repositories: string[], overviews: Overviews): Record<RepoFilter, number> {
  const count = (filter: RepoFilter) => repositories.filter((path) => matchesFilter(overviews[path], filter)).length
  return { all: repositories.length, changes: count('changes'), behind: count('behind'), ahead: count('ahead'), errors: count('errors'), 'no-upstream': count('no-upstream') }
}

/** Lower values need attention sooner. */
export function attentionRank(item: RepoOverview | undefined): number {
  if (!item) return 7
  if (item.error) return 0
  if (item.conflicted > 0 || item.operation) return 1
  if (item.behind > 0) return 2
  if (hasChanges(item)) return 3
  if (item.ahead > 0) return 4
  return item.upstream === null ? 5 : 6
}

const nameOf = (path: string) => path.split('/').pop() ?? path

/** The folder that holds a repository, with either path separator. */
export function parentOf(path: string): string {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return cut > 0 ? path.slice(0, cut) : path
}

/** Natural, case-insensitive order: "Component 2" comes before "Component 10". */
const naturalOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
export const byName = (a: string, b: string) => naturalOrder.compare(a, b)

export function buildListing(workspace: Workspace, overviews: Overviews, options: ListingOptions): Listing {
  const needle = options.search.trim().toLowerCase()
  const filtering = needle.length > 0 || options.filter !== 'all'
  const items: ListItem[] = []
  const visible: string[] = []

  const matches = (path: string) => matchesFilter(overviews[path], options.filter) && (!needle || path.toLowerCase().includes(needle) || (overviews[path]?.branch ?? '').toLowerCase().includes(needle))
  const compare = (a: string, b: string) => (options.sort === 'attention' ? attentionRank(overviews[a]) - attentionRank(overviews[b]) : 0) || byName(nameOf(a), nameOf(b))
  // Sorting by name orders the groups too; the stored order is kept for the other sorts.
  const groups = options.sort === 'name' ? [...workspace.groups].sort((a, b) => byName(a.name, b.name)) : workspace.groups

  for (const group of groups) {
    const matching = group.repositories.filter(matches).sort(compare)
    if (filtering && matching.length === 0) continue

    const collapsed = options.collapsed.includes(group.id)
    items.push({ kind: 'group', group, matching, collapsed })
    if (collapsed) continue

    if (matching.length === 0) items.push({ kind: 'empty', groupId: group.id })
    for (const path of matching) {
      items.push({ kind: 'repo', path })
      visible.push(path)
    }
  }

  return { items, visible }
}

export type NavigationKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End' | 'PageDown' | 'PageUp'

/**
 * Index of the item that takes keyboard focus after a navigation key, skipping
 * placeholder rows. With nothing focused yet, moving down starts at the top and
 * moving up starts at the bottom. Returns -1 when no item can take focus.
 */
export function moveFocus(items: ListItem[], current: number, key: NavigationKey, pageSize: number): number {
  const focusable = items.flatMap((item, index) => (item.kind === 'empty' ? [] : [index]))
  if (focusable.length === 0) return -1

  const position = focusable.indexOf(current)
  const last = focusable.length - 1
  const step = (delta: number, fromNothing: number) => (position < 0 ? fromNothing : Math.min(last, Math.max(0, position + delta)))
  const next = {
    Home: 0,
    End: last,
    ArrowDown: step(1, 0),
    ArrowUp: step(-1, last),
    PageDown: step(pageSize, 0),
    PageUp: step(-pageSize, 0)
  }[key]
  return focusable[next]
}

/** Index of the group header a repository row belongs to, or -1. */
export function parentGroupIndex(items: ListItem[], index: number): number {
  for (let candidate = index - 1; candidate >= 0; candidate--) {
    if (items[candidate].kind === 'group') return candidate
  }
  return -1
}

/** Repositories between two list positions, both included, in list order. */
export function repositoriesBetween(items: ListItem[], from: number, to: number): string[] {
  const start = Math.max(0, Math.min(from, to))
  const end = Math.max(from, to)
  return items.slice(start, end + 1).flatMap((item) => (item.kind === 'repo' ? [item.path] : []))
}

/** The collapsed groups after collapsing or expanding every one of the given groups; other workspaces keep theirs. */
export function collapseAll(collapsed: string[], groupIds: string[], collapse: boolean): string[] {
  const others = collapsed.filter((id) => !groupIds.includes(id))
  return collapse ? [...others, ...groupIds] : others
}
