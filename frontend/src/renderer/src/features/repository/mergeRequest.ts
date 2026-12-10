import type { Branch } from '../../../../shared/types'
import { api, errorMessage, rpc } from '../../api'
import { useRepository } from '../../stores/repository'
import { useUi } from '../../stores/ui'
import { isWorkBranch } from './branches'

export { isWorkBranch }

/** What the server printed after a push: a link to create the merge request, or to the open one. */
export interface PushResult {
  mergeRequestUrl: string | null
  mergeRequestExists: boolean
}

export function currentBranch(): Branch | undefined {
  return useRepository.getState().snapshot.branches.find((branch) => branch.isCurrent)
}

function remoteOf(branch: Branch): string | undefined {
  return branch.upstream?.split('/')[0] ?? useRepository.getState().snapshot.remotes[0]?.name
}

const open = (url: string) => void api.openExternal(url)

/** Opens the page that creates a merge request from the branch, built from the remote's address. */
export async function openMergeRequest(branch: Branch): Promise<void> {
  const repo = useRepository.getState().repo
  if (!repo) return
  try {
    open(await rpc<string>('GetMergeRequestUrl', { repo, branch: branch.name, remote: remoteOf(branch) ?? null }))
  } catch (error) {
    useUi.getState().showError(errorMessage(error))
  }
}

/**
 * Pushes a branch, setting its upstream the first time. Afterwards it opens the merge request
 * when asked to, or offers it in the toast. The server's own link wins: GitLab says whether a
 * merge request is already open, so none is created twice.
 */
export async function pushBranch(branch: Branch, openAfter = false): Promise<boolean> {
  const remote = remoteOf(branch)
  if (!remote) {
    useUi.getState().showError('This repository has no remotes to push to.')
    return false
  }
  let result: PushResult = { mergeRequestUrl: null, mergeRequestExists: false }
  const pushed = await useRepository.getState().run(
    async (repo) => {
      result = await rpc<PushResult>('PushBranch', { repo, remote, branch: branch.name, forceWithLease: false, setUpstream: !branch.upstream })
    },
    { busy: 'Pushing' }
  )
  if (!pushed) return false

  const { notify } = useUi.getState()
  const link = result.mergeRequestUrl
  if (link && result.mergeRequestExists) {
    if (openAfter) open(link)
    notify(`Pushed ${branch.name}. A merge request is already open${openAfter ? '; it opened in the browser' : ''}.`, openAfter ? undefined : [{ label: 'View merge request', primary: true, run: () => open(link) }])
  } else if (openAfter) {
    if (link) open(link)
    else await openMergeRequest(branch)
    notify(`Pushed ${branch.name}. The merge request page opened in the browser.`)
  } else if (link || isWorkBranch(branch)) {
    notify(`Pushed ${branch.name}.`, [{ label: 'Create merge request', primary: true, run: () => (link ? open(link) : void openMergeRequest(branch)) }])
  } else {
    notify('Push complete')
  }
  return true
}

/** After a commit on a work branch, offers to push it and open its merge request. */
export async function offerMergeRequest(): Promise<void> {
  const branch = currentBranch()
  if (!branch || !isWorkBranch(branch) || useRepository.getState().snapshot.remotes.length === 0) return
  const settings = await rpc<{ offerMergeRequest: boolean }>('GetSettings').catch(() => null)
  if (!settings?.offerMergeRequest) return
  useUi.getState().notify(`Committed to ${branch.name}.`, [
    { label: 'Push', run: () => void pushBranch(currentBranch() ?? branch) },
    { label: 'Push and open merge request', primary: true, run: () => void pushBranch(currentBranch() ?? branch, true) }
  ])
}
