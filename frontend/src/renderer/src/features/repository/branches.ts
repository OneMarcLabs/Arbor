import type { Branch } from '../../../../shared/types'

// Long-lived branches: merge requests come from them, rarely for them.
const MAINLINE_BRANCHES = new Set(['main', 'master', 'develop', 'development', 'trunk', 'release', 'hotfix'])

/** A branch that work happens on, so a merge request is the usual next step. */
export function isWorkBranch(branch: Pick<Branch, 'name' | 'isRemote'>): boolean {
  return !branch.isRemote && !MAINLINE_BRANCHES.has(branch.name)
}
