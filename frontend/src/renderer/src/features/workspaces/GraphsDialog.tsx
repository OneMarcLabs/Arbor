import { useCallback, useEffect, useState } from 'react'
import type { Workspace } from '../../../../shared/types'
import { errorMessage, rpc } from '../../api'
import { useUi } from '../../stores/ui'
import { repositoryName } from './dependencies'
import { graphSummary, pendingGraphs, useGraphs, type GraphTool, type WorkspaceGraphs } from './graphs'

/**
 * The code graphs of a workspace: how many are built and up to date, and the buttons to build
 * what is missing or to start again. The graphs are made by graphify, which the user installs.
 */
export function GraphsDialog({ workspace, onClose }: { workspace: Workspace; onClose: () => void }) {
  const { building, result, failure, build, stop } = useGraphs()
  const [tool, setTool] = useState<GraphTool | null>(null)
  const [graphs, setGraphs] = useState<WorkspaceGraphs | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const running = building === workspace.id
  const busyElsewhere = building !== null && !running

  const refresh = useCallback(
    () => rpc<WorkspaceGraphs>('GetWorkspaceGraphs', { workspaceId: workspace.id }).then(setGraphs, (error) => setProblem(errorMessage(error))),
    [workspace.id]
  )

  useEffect(() => {
    rpc<GraphTool>('GetGraphTool').then(setTool, (error) => setProblem(errorMessage(error)))
  }, [])

  // While a build runs the counts are read again and again; that is its progress.
  useEffect(() => {
    void refresh()
    if (!running) return
    const timer = setInterval(() => void refresh(), 1500)
    return () => clearInterval(timer)
  }, [refresh, running])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const pending = pendingGraphs(graphs)
  const outcome = result?.workspaceId === workspace.id ? result.outcome : null
  const rebuild = async () => {
    if (await useUi.getState().confirm('Clear and rebuild the graphs', `Every graph of ${workspace.name} is deleted and built again. The repositories are not touched.`, 'Clear and rebuild')) void build(workspace.id, true)
  }

  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog wide graphs" role="dialog" aria-modal="true" aria-label="Code graphs">
        <h2>Code graphs of {workspace.name}</h2>
        {problem && <p className="danger-text" role="alert">{problem}</p>}
        {tool && !tool.found && (
          <p className="graph-missing" role="status">
            <strong>graphify was not found.</strong> {tool.problem} Arbor builds these graphs with graphify, a separate tool: install it with <code>pipx install graphifyy</code>, or give its full path in Settings, under Code graphs.
          </p>
        )}
        {tool?.found && <p className="muted">Built by graphify {tool.version} from the commit checked out in each repository, and kept in Arbor's data folder. A graph is stale when its repository has moved to another commit.</p>}
        <p className="graph-counts" role="status">{graphs ? graphSummary(graphs) : 'Reading the graphs…'}{running && ' · building…'}</p>
        {busyElsewhere && <p className="muted">The graphs of another workspace are being built. One build runs at a time.</p>}
        {failure && <p className="danger-text" role="alert">{failure}</p>}
        {outcome && !running && (
          <div className="graph-outcome">
            <p>{outcome.built} built{outcome.failed.length > 0 && `, ${outcome.failed.length} failed`}.</p>
            {outcome.failed.length > 0 && (
              <ul className="graph-failures">
                {outcome.failed.map((item) => (
                  <li key={item.repository} title={item.repository}><strong>{repositoryName(item.repository)}</strong> <span className="muted">{item.message}</span></li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="actions">
          <button className="graph-rebuild" disabled={!tool?.found || building !== null || !graphs || graphs.repositories === 0} onClick={() => void rebuild()}>Clear and rebuild</button>
          <button onClick={onClose}>Close</button>
          {running ? (
            <button className="primary" onClick={stop}>Stop</button>
          ) : (
            <button className="primary" disabled={!tool?.found || building !== null || pending === 0} onClick={() => void build(workspace.id, false)}>
              {pending === 0 ? 'Up to date' : `Build ${pending} ${pending === 1 ? 'graph' : 'graphs'}`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
