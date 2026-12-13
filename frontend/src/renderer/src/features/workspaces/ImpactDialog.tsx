import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { Workspace } from '../../../../shared/types'
import { errorMessage, rpc } from '../../api'
import { repositoryName, withRelated, type DependencyMap, type RepositoryLink } from './dependencies'
import { byFile, type AffectedView } from './impact'

/**
 * What a change reaches. Inside the repository, the code graph names what depends on a type, a
 * function or a file. Beyond it, the dependency map names the repositories that use its packages.
 */
export function ImpactDialog({ workspace, repository, onSelect, onClose }: { workspace: Workspace; repository: string; onSelect: (paths: string[], reveal: string) => void; onClose: () => void }) {
  const [name, setName] = useState('')
  const [asked, setAsked] = useState<string | null>(null)
  const [view, setView] = useState<AffectedView | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [usedBy, setUsedBy] = useState<RepositoryLink[] | null>(null)

  useEffect(() => {
    let current = true
    rpc<DependencyMap>('GetWorkspaceDependencies', { workspaceId: workspace.id }).then(
      (map) => current && setUsedBy(map.related.find((entry) => entry.repository === repository)?.usedBy ?? []),
      () => current && setUsedBy([])
    )
    return () => {
      current = false
    }
  }, [workspace.id, repository])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const ask = async (event: FormEvent) => {
    event.preventDefault()
    const wanted = name.trim()
    if (!wanted || busy) return
    setBusy(true)
    setFailure(null)
    try {
      setView(await rpc<AffectedView>('GetAffected', { workspaceId: workspace.id, repository, name: wanted }))
      setAsked(wanted)
    } catch (error) {
      setView(null)
      setFailure(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const files = useMemo(() => byFile(view?.nodes ?? []), [view])
  const related = usedBy ? withRelated({ repository, dependsOn: [], usedBy }) : [repository]

  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog wide impact" role="dialog" aria-modal="true" aria-label="What a change affects">
        <h2>What a change affects in {repositoryName(repository)}</h2>
        <form className="impact-ask" onSubmit={(event) => void ask(event)}>
          <input autoFocus aria-label="Type, function or file" placeholder="The name of a type, a function or a file, such as OrderService" value={name} spellCheck={false} onChange={(event) => setName(event.target.value)} />
          <button className="primary" type="submit" disabled={!name.trim() || busy}>{busy ? 'Looking…' : 'Look'}</button>
        </form>
        {failure && <p className="danger-text" role="alert">{failure}</p>}
        {view && !view.matched && <p className="muted" role="status">The code graph has no single type, function or file called {asked}. Try the exact name, or a more specific one.</p>}
        {view?.matched && (
          <section className="impact-inside" aria-label="In this repository">
            <h3>In this repository <span className="count">{view.nodes.length}</span></h3>
            {view.stale && <p className="muted">The code graph is older than the commit checked out, so this may be out of date.</p>}
            {view.nodes.length === 0 ? (
              <p className="muted">Nothing in this repository depends on {asked}.</p>
            ) : (
              <ul className="impact-files">
                {files.map((group) => (
                  <li key={group.file}>
                    <strong title={group.file}>{group.file}</strong>
                    <ul>
                      {group.nodes.map((node, index) => (
                        <li key={`${node.label}:${node.line}:${index}`}>
                          <span className="impact-line">{node.line === null ? '' : `L${node.line}`}</span>
                          <span>{node.label}</span>
                          <span className="muted">{node.relation.replaceAll('_', ' ')}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        <section className="impact-outside" aria-label="Other repositories">
          <h3>Other repositories <span className="count">{usedBy?.length ?? ''}</span></h3>
          {usedBy === null && <p className="muted">Reading the dependencies…</p>}
          {usedBy?.length === 0 && <p className="muted">No other repository of this workspace uses a package this one publishes.</p>}
          {usedBy && usedBy.length > 0 && (
            <>
              <p className="muted">These use the packages this repository publishes, so a change here can reach them. The code graph does not look across repositories; this comes from the dependencies of the workspace.</p>
              <ul className="impact-repositories">
                {usedBy.map((link) => (
                  <li key={link.repository} title={link.repository}><strong>{repositoryName(link.repository)}</strong> <span className="muted">through {link.packages.join(', ')}</span></li>
                ))}
              </ul>
            </>
          )}
        </section>
        <div className="actions">
          <button onClick={onClose}>Close</button>
          <button className="primary" disabled={!usedBy || usedBy.length === 0} onClick={() => onSelect(related, repository)}>Select with these ({related.length})</button>
        </div>
      </div>
    </div>
  )
}
