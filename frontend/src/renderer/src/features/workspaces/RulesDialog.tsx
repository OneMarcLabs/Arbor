import { useEffect, useState } from 'react'
import type { RulesPreview, WorkspaceChange } from '../../../../shared/types'
import { errorMessage, rpc } from '../../api'
import { useUi } from '../../stores/ui'
import { useWorkspaces } from '../../stores/workspaces'

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

function changeSummary(change: WorkspaceChange): string {
  if (change.isNew) return 'new workspace'
  const parts = [change.added && `${change.added} added`, change.moved && `${change.moved} moved`, change.removed && `${change.removed} removed`].filter(Boolean)
  return parts.length ? parts.join(', ') : 'no changes'
}

function WorkspacePreview({ change }: { change: WorkspaceChange }) {
  const [open, setOpen] = useState(false)
  return (
    <li className="rules-workspace">
      <button className="rules-workspace-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="rules-name">{change.name}</span>
        <span className="muted">
          {plural(change.repositories, 'repository', 'repositories')} in {plural(change.groups.length, 'group')}
        </span>
        <span className={`rules-change ${change.isNew || change.added + change.moved + change.removed > 0 ? 'changed' : ''}`}>{changeSummary(change)}</span>
      </button>
      {open && (
        <ul className="rules-groups">
          {change.groups.map((group) => (
            <li key={group.name}>
              <span>{group.name}</span>
              {group.isNew && !change.isNew && <span className="chip">new</span>}
              <span className="count">{group.repositories}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

/**
 * Previews what a rules file does to the workspaces and applies it on confirmation. Nothing
 * is written before Apply, and Apply plans again from disk so new repositories are included.
 */
export function RulesDialog({ rulesFile, onClose }: { rulesFile: string; onClose: () => void }) {
  const [preview, setPreview] = useState<RulesPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)
  const [showUnmatched, setShowUnmatched] = useState(false)

  useEffect(() => {
    rpc<RulesPreview>('PreviewWorkspaceRules', { rulesFile })
      .then(setPreview)
      .catch((reason) => setError(errorMessage(reason)))
  }, [rulesFile])

  const apply = async () => {
    setApplying(true)
    try {
      const applied = await rpc<RulesPreview>('ApplyWorkspaceRules', { rulesFile })
      const { load, select } = useWorkspaces.getState()
      await load()
      const first = useWorkspaces.getState().workspaces.find((workspace) => workspace.name === applied.workspaces[0]?.name)
      const active = useWorkspaces.getState().workspaces.find((workspace) => workspace.id === useWorkspaces.getState().activeId)
      if (first && active?.rulesFile !== first.rulesFile) await select(first.id)
      useUi.getState().notify(`Rules applied: ${plural(applied.workspaces.length, 'workspace')} updated.`)
      onClose()
    } catch (reason) {
      setError(errorMessage(reason))
      setApplying(false)
    }
  }

  const unmatched = preview?.unmatched ?? []
  return (
    <div className="overlay">
      <div className="dialog wide rules-dialog" role="dialog" aria-label="Apply workspace rules">
        <h2>Apply workspace rules</h2>
        <p className="muted rules-file" title={rulesFile}>
          <bdi>{rulesFile}</bdi>
        </p>
        {error && <p className="rules-error">{error}</p>}
        {!preview && !error && <p className="muted">Scanning repositories...</p>}
        {preview && (
          <>
            <p>
              {plural(preview.found, 'repository', 'repositories')} found under <code>{preview.root}</code>. Workspaces built by rules are rebuilt on every apply; other workspaces are not touched.
            </p>
            <ul className="rules-workspaces">
              {preview.workspaces.map((change) => (
                <WorkspacePreview key={change.name} change={change} />
              ))}
            </ul>
            {unmatched.length > 0 && (
              <div className="rules-unmatched">
                <button className="link" onClick={() => setShowUnmatched(!showUnmatched)}>
                  {unmatched.length} match no rule and {preview.unmatchedTarget ? `go to ${preview.unmatchedTarget.workspace} / ${preview.unmatchedTarget.group}` : 'are left out'}
                </button>
                {showUnmatched && (
                  <ul className="check-list">
                    {unmatched.map((path) => (
                      <li key={path}>{path.slice(preview.root.length + 1) || path}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
        <div className="actions">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!preview || applying || preview.workspaces.length === 0} onClick={() => void apply()}>
            {applying ? 'Applying...' : 'Apply'}
          </button>
        </div>
      </div>
    </div>
  )
}
