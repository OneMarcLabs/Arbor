import { api, errorMessage, rpc } from '../../api'
import { useRepository } from '../../stores/repository'
import { useUi } from '../../stores/ui'
import { currentBranch, pushBranch } from './mergeRequest'

const run: ReturnType<typeof useRepository.getState>['run'] = (work, labels) => useRepository.getState().run(work, labels)

export const fetchCurrent = () => run((repo) => rpc('FetchAll', { repo, prune: true }), { busy: 'Fetching', done: 'Fetch complete' })

export const pullCurrent = () => run((repo) => rpc('PullBranch', { repo, mode: 'fast-forward-only' }), { busy: 'Pulling', done: 'Pull complete' })

export function pushCurrent(): void {
  const current = currentBranch()
  if (current) void pushBranch(current)
}

export function openInEditor(path: string): void {
  rpc('OpenInEditor', { path }).catch((error) => useUi.getState().showError(errorMessage(error)))
}

/** The file manager's name on this system, for labels: Explorer on Windows, Finder on macOS. */
export const fileManagerLabel = api.platform === 'win32' ? 'Open in Explorer' : api.platform === 'darwin' ? 'Open in Finder' : 'Open in file manager'

export function showInFileManager(path: string): void {
  api.showFolder(path).catch((error) => useUi.getState().showError(errorMessage(error)))
}

export function openOnWeb(repo: string): void {
  rpc<string>('GetRepositoryWebUrl', { repo })
    .then((url) => api.openExternal(url))
    .catch((error) => useUi.getState().showError(errorMessage(error)))
}
