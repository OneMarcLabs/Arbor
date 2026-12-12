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
