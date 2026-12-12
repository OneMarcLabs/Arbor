import { useState } from 'react'
import type { FoundRepository, Workspace } from '../../../../shared/types'
import { useWorkspaces } from '../../stores/workspaces'
import { defaultImportGroup, RECENT_GROUP } from './importing'

/** What an import added, so the view can show where it went. */
export interface Imported {
  groupId: string
  paths: string[]
}

// Stands for the group of recent imports while it does not exist yet.
const NEW_GROUP = 'new'

export interface ImportRequest {
  root: string
  /** The repositories the workspace does not have yet. */
  found: FoundRepository[]
  /** How many of the scanned repositories were left out for being in the workspace already. */
  known: number
}

export function ImportDialog({ workspace, request, onClose }: { workspace: Workspace; request: ImportRequest; onClose: (imported?: Imported) => void }) {
  const mutate = useWorkspaces((s) => s.mutate)
  const paths = request.found.map((found) => found.path)
  // A submodule follows the commit its parent records, so it only joins batch operations when asked to.
  const [chosen, setChosen] = useState<string[]>(request.found.filter((found) => !found.submodule).map((found) => found.path))
  const [groupId, setGroupId] = useState(() => defaultImportGroup(workspace) ?? NEW_GROUP)
  const offersNewGroup = defaultImportGroup(workspace) === null
  const allChosen = request.found.length > 0 && chosen.length === request.found.length

  const toggle = (path: string) => setChosen(chosen.includes(path) ? chosen.filter((item) => item !== path) : [...chosen, path])

  const submit = async () => {
    const current = () => useWorkspaces.getState().workspaces.find((item) => item.id === workspace.id)
    let target = groupId
    if (target === NEW_GROUP) {
      await mutate('AddGroup', { workspaceId: workspace.id, name: RECENT_GROUP })
      target = current()?.groups.find((group) => group.name === RECENT_GROUP)?.id ?? ''
      // Without the group there is nowhere to import to; the failure has been reported.
      if (!target) return onClose()
    }
    await mutate('ImportRepositories', { workspaceId: workspace.id, groupId: target, paths: chosen })
    const before = new Set(workspace.groups.flatMap((group) => group.repositories))
    const added = current()?.groups.find((group) => group.id === target)?.repositories.filter((path) => !before.has(path)) ?? []
    onClose({ groupId: target, paths: added })
  }

  return (
    <div className="overlay">
      <div className="dialog wide">
        <h2>Import repositories</h2>
        <p className="muted">
          {request.found.length} found in {request.root}
          {request.known > 0 && `, ${request.known} more already in this workspace`}
        </p>
        <label>
          Group
          <select value={groupId} onChange={(event) => setGroupId(event.target.value)}>
            {offersNewGroup && <option value={NEW_GROUP}>{RECENT_GROUP} (new group)</option>}
            {workspace.groups.map((group) => (
              <option key={group.id} value={group.id}>{group.name}</option>
            ))}
          </select>
        </label>
        <label className="check-all">
          <input
            type="checkbox"
            ref={(node) => {
              if (node) node.indeterminate = chosen.length > 0 && !allChosen
            }}
            checked={allChosen}
            disabled={request.found.length === 0}
            onChange={() => setChosen(allChosen ? [] : paths)}
          />
          Select all ({chosen.length} of {request.found.length})
        </label>
        <ul className="check-list">
          {request.found.map(({ path, submodule }) => (
            <li key={path}>
              <label>
                <input type="checkbox" checked={chosen.includes(path)} onChange={() => toggle(path)} /> {path.slice(request.root.length + 1) || path}
                {submodule && <span className="badge">submodule</span>}
              </label>
            </li>
          ))}
        </ul>
        <div className="actions">
          <button onClick={() => onClose()}>Cancel</button>
          <button className="primary" disabled={chosen.length === 0 || !groupId} onClick={() => void submit()}>Import {chosen.length}</button>
        </div>
      </div>
    </div>
  )
}
