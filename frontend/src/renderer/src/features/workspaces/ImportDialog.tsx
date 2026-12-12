import { useState } from 'react'
import type { FoundRepository, Workspace } from '../../../../shared/types'
import { useWorkspaces } from '../../stores/workspaces'

export interface ImportRequest {
  root: string
  found: FoundRepository[]
}

export function ImportDialog({ workspace, request, onClose }: { workspace: Workspace; request: ImportRequest; onClose: () => void }) {
  const mutate = useWorkspaces((s) => s.mutate)
  const paths = request.found.map((found) => found.path)
  // A submodule follows the commit its parent records, so it only joins batch operations when asked to.
  const [chosen, setChosen] = useState<string[]>(request.found.filter((found) => !found.submodule).map((found) => found.path))
  const [groupId, setGroupId] = useState(workspace.groups[0]?.id ?? '')
  const allChosen = request.found.length > 0 && chosen.length === request.found.length

  const toggle = (path: string) => setChosen(chosen.includes(path) ? chosen.filter((item) => item !== path) : [...chosen, path])

  const submit = async () => {
    await mutate('ImportRepositories', { workspaceId: workspace.id, groupId, paths: chosen })
    onClose()
  }

  return (
    <div className="overlay">
      <div className="dialog wide">
        <h2>Import repositories</h2>
        <p className="muted">{request.found.length} found in {request.root}</p>
        <label>
          Group
          <select value={groupId} onChange={(event) => setGroupId(event.target.value)}>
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
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={chosen.length === 0 || !groupId} onClick={() => void submit()}>Import {chosen.length}</button>
        </div>
      </div>
    </div>
  )
}
