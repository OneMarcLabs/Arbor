import { useEffect, useState } from 'react'
import { api } from '../../api'
import { Icon } from '../../components/Icon'
import { useRepository } from '../../stores/repository'
import { ACTION_NAMES, useWorkspaces } from '../../stores/workspaces'
import { baseName } from '../repository/format'

function useBatchActivity(): string | null {
  return useWorkspaces((s) => {
    if (s.batch?.phase !== 'running') return null
    const total = s.batch.plan.filter((item) => item.run).length
    const finished = Object.values(s.batch.items).filter((item) => item.state !== 'running').length
    return `${ACTION_NAMES[s.batch.action]} ${finished} of ${total}`
  })
}

export function StatusBar({ onOpenPalette, onOpenChangelog }: { onOpenPalette: () => void; onOpenChangelog: () => void }) {
  const repo = useRepository((s) => s.repo)
  const status = useRepository((s) => s.snapshot.status)
  const activity = useRepository((s) => s.activity)
  const batchActivity = useBatchActivity()
  const workspaceName = useWorkspaces((s) => s.workspaces.find((workspace) => workspace.id === s.activeId)?.name)
  const [version, setVersion] = useState('')
  const changes = status.entries.length

  useEffect(() => {
    void api.appVersion().then(setVersion)
  }, [])

  return (
    <footer className="status-bar">
      {repo ? (
        <>
          <span className="status-item" title={repo}>{baseName(repo)}</span>
          <span className="status-item status-branch"><Icon name="branch" size={13} /> {status.head ?? 'detached'}</span>
          {status.upstream && <span className="status-item">↑{status.ahead} ↓{status.behind}</span>}
          <span className="status-item">{changes === 0 ? 'No changes' : `${changes} changed`}</span>
        </>
      ) : (
        workspaceName && <span className="status-item">{workspaceName}</span>
      )}
      <div className="spacer" />
      {activity && (
        <span className="status-item status-activity" role="status">
          <span className="spinner" aria-hidden="true" /> {activity}
        </span>
      )}
      {batchActivity && (
        <button className="status-item status-button status-activity" role="status" title="Show the batch" onClick={useWorkspaces.getState().showBatch}>
          <span className="spinner" aria-hidden="true" /> {batchActivity}
        </button>
      )}
      <button className="status-item status-button" onClick={onOpenPalette}>
        <Icon name="search" size={13} /> Ctrl+K
      </button>
      <button className="status-item status-button status-version" title="What's new" onClick={onOpenChangelog}>
        Arbor {version}
      </button>
    </footer>
  )
}
