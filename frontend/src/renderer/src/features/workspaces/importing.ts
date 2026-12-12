import type { Workspace } from '../../../../shared/types'

/** One spelling per folder: separators and a trailing one do not matter, and neither does case where the file system ignores it. */
function pathKey(path: string, ignoreCase: boolean): string {
  const key = path.replaceAll('\\', '/').replace(/\/+$/, '')
  return ignoreCase ? key.toLowerCase() : key
}

/** The scanned repositories that the workspace does not have yet, in any of its groups. */
export function notInWorkspace(found: string[], workspace: Workspace, ignoreCase: boolean): string[] {
  const known = new Set(workspace.groups.flatMap((group) => group.repositories).map((path) => pathKey(path, ignoreCase)))
  return found.filter((path) => !known.has(pathKey(path, ignoreCase)))
}

/** The group that collects what is imported into a workspace that already has repositories. */
export const RECENT_GROUP = 'Recently imported'

/**
 * Where an import goes unless the user picks another group. In a workspace with repositories the
 * newcomers stay together, so they are easy to find: in the group above, to be created (null)
 * when it does not exist. An empty workspace has nothing to tell them apart from, and takes its first group.
 */
export function defaultImportGroup(workspace: Workspace): string | null {
  const busy = workspace.groups.some((group) => group.repositories.length > 0)
  if (!busy && workspace.groups.length > 0) return workspace.groups[0].id
  return workspace.groups.find((group) => group.name === RECENT_GROUP)?.id ?? null
}
