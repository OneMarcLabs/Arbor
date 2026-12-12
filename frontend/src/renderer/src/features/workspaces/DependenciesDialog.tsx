import { useEffect, useMemo, useState } from 'react'
import type { Workspace } from '../../../../shared/types'
import { errorMessage, rpc } from '../../api'
import { Icon } from '../../components/Icon'
import { byReach, matching, repositoryName, withRelated, type DependencyMap, type RepositoryLink } from './dependencies'

function Links({ title, empty, links, onOpen }: { title: string; empty: string; links: RepositoryLink[]; onOpen: (path: string) => void }) {
  return (
    <section className="dependency-links">
      <h3>{title} <span className="count">{links.length}</span></h3>
      {links.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <ul>
          {links.map((link) => (
            <li key={link.repository}>
              <button className="link" title={link.repository} onClick={() => onOpen(link.repository)}>{repositoryName(link.repository)}</button>
              <span className="muted">through {link.packages.join(', ')}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * How the repositories of the workspace depend on each other, read from the packages their
 * project files publish and use. Opens on the whole workspace or on one repository.
 */
export function DependenciesDialog({ workspace, focus, onSelect, onClose }: { workspace: Workspace; focus: string | null; onSelect: (paths: string[], reveal: string) => void; onClose: () => void }) {
  const [map, setMap] = useState<DependencyMap | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [shown, setShown] = useState<string | null>(focus)
  const [search, setSearch] = useState('')

  useEffect(() => {
    let current = true
    rpc<DependencyMap>('GetWorkspaceDependencies', { workspaceId: workspace.id }).then(
      (loaded) => current && setMap(loaded),
      (error) => current && setFailure(errorMessage(error))
    )
    return () => {
      current = false
    }
  }, [workspace.id])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const listed = useMemo(() => (map ? matching(byReach(map.related), search) : []), [map, search])
  const entry = shown && map ? (map.related.find((item) => item.repository === shown) ?? { repository: shown, dependsOn: [], usedBy: [] }) : null

  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog wide dependencies" role="dialog" aria-modal="true" aria-label="Dependencies">
        <h2>{entry ? repositoryName(entry.repository) : `Dependencies in ${workspace.name}`}</h2>
        {failure && <p className="danger-text" role="alert">{failure}</p>}
        {!map && !failure && <p className="muted">Reading the project files of {workspace.groups.reduce((total, group) => total + group.repositories.length, 0)} repositories…</p>}
        {map && entry && (
          <>
            <p className="muted" title={entry.repository}>{entry.repository}</p>
            <div className="dependency-sides">
              <Links title="Depends on" empty="Uses no package published by another repository of this workspace." links={entry.dependsOn} onOpen={setShown} />
              <Links title="Used by" empty="No other repository of this workspace uses a package it publishes." links={entry.usedBy} onOpen={setShown} />
            </div>
          </>
        )}
        {map && !entry && (
          <>
            <p className="muted">
              {map.related.length} of {map.repositories} repositories are linked, by {map.links} {map.links === 1 ? 'dependency' : 'dependencies'}. Read from the packages that .NET project files and package.json files publish and use.
            </p>
            {map.related.length > 0 && <input aria-label="Filter dependencies" placeholder="Filter by repository or package" value={search} onChange={(event) => setSearch(event.target.value)} />}
            <ul className="dependency-list">
              {listed.map((item) => (
                <li key={item.repository}>
                  <button className="dependency-row" title={item.repository} onClick={() => setShown(item.repository)}>
                    <span className="dependency-name">{repositoryName(item.repository)}</span>
                    <span className="muted">depends on {item.dependsOn.length}</span>
                    <span className="muted">used by {item.usedBy.length}</span>
                    <Icon name="chevron" size={12} />
                  </button>
                </li>
              ))}
              {map.related.length > 0 && listed.length === 0 && <li className="muted dependency-none">Nothing matches.</li>}
            </ul>
          </>
        )}
        <div className="actions">
          {entry && <button className="dependency-back" onClick={() => setShown(null)}>All dependencies</button>}
          <button onClick={onClose}>Close</button>
          {entry && (
            <button className="primary" disabled={entry.dependsOn.length + entry.usedBy.length === 0} onClick={() => onSelect(withRelated(entry), entry.repository)}>
              Select with related ({withRelated(entry).length})
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
