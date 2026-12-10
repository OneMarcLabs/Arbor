import { useState } from 'react'
import { rpc } from '../../api'
import { Icon, type IconName } from '../../components/Icon'
import { Splitter, usePersistedSize } from '../../components/Splitter'
import { useRepository } from '../../stores/repository'
import { useUi } from '../../stores/ui'
import { fetchCurrent, openInEditor, openOnWeb, pullCurrent, pushCurrent } from './actions'
import { BlameView, ConflictView, DiffView, HistoryView, ReflogPanel } from './CenterViews'
import { DetailsPanel } from './DetailsPanel'
import { GraphView } from './GraphView'
import { Sidebar } from './Sidebar'
import { Terminal } from './Terminal'

function ToolButton({ icon, label, title, disabled, active, onClick }: { icon: IconName; label: string; title?: string; disabled?: boolean; active?: boolean; onClick: () => void }) {
  return (
    <button className={`tool ${active ? 'on' : ''}`} title={title} disabled={disabled} onClick={onClick}>
      <Icon name={icon} size={18} />
      <span>{label}</span>
    </button>
  )
}

function OperationBanner() {
  const operation = useRepository((s) => s.snapshot.operation)
  const run = useRepository((s) => s.run)
  if (!operation) return null
  return (
    <div className="banner">
      <span>A {operation} is in progress. Resolve any conflicts, then continue.</span>
      <button onClick={() => void run((repo) => rpc('ContinueOperation', { repo, operation }))}>Continue</button>
      <button onClick={() => void run((repo) => rpc('AbortOperation', { repo, operation }))}>Abort</button>
    </div>
  )
}

export function RepositoryView() {
  const repo = useRepository((s) => s.repo)!
  const view = useRepository((s) => s.view)
  const snapshot = useRepository((s) => s.snapshot)
  const busy = useRepository((s) => s.busy)
  const bottom = useRepository((s) => s.bottom)
  const run = useRepository((s) => s.run)
  const toggleBottom = useRepository((s) => s.toggleBottom)
  const { ask } = useUi.getState()
  const [filter, setFilter] = useState('')
  const [leftWidth, setLeftWidth] = usePersistedSize('arbor-left-width', 220, 150, 480)
  const [rightWidth, setRightWidth] = usePersistedSize('arbor-right-width', 360, 260, 720)
  const [bottomHeight, setBottomHeight] = usePersistedSize('arbor-bottom-height', 260, 120, 640)
  const { status, branches, remotes, stashes } = snapshot
  const current = branches.find((branch) => branch.isCurrent)

  const createBranch = async () => {
    const values = await ask({ title: 'Create branch', message: 'From the current HEAD.', fields: [{ name: 'name', label: 'Branch name' }], confirmLabel: 'Create' })
    if (values) await run((cwd) => rpc('CreateBranch', { repo: cwd, name: values.name, start: 'HEAD', switchTo: true }))
  }

  const stash = async () => {
    const values = await ask({ title: 'Stash changes', fields: [{ name: 'message', label: 'Message', hint: 'Optional.' }], confirmLabel: 'Stash' })
    if (values) await run((cwd) => rpc('PushStash', { repo: cwd, message: values.message, includeUntracked: true }))
  }

  return (
    <div className="repository">
      <div className="toolbar">
        <div className="tool-group">
          <ToolButton icon="fetch" label="Fetch" disabled={busy} onClick={() => void fetchCurrent()} />
          <ToolButton icon="pull" label="Pull" disabled={busy} onClick={() => void pullCurrent()} />
          <ToolButton icon="push" label="Push" disabled={busy || !current || remotes.length === 0} onClick={pushCurrent} />
          <ToolButton icon="branch" label="Branch" disabled={busy} onClick={() => void createBranch()} />
          <ToolButton icon="stash" label="Stash" disabled={busy} onClick={() => void stash()} />
          <ToolButton icon="pop" label="Pop" disabled={busy || stashes.length === 0} onClick={() => void run((cwd) => rpc('PopStash', { repo: cwd, stash: stashes[0].ref }))} />
        </div>
        <div className="head-info">
          <Icon name="branch" />
          <strong>{status.head ?? 'detached'}</strong>
          {(status.ahead > 0 || status.behind > 0) && <span className="counts">↑{status.ahead} ↓{status.behind}</span>}
        </div>
        <input className="search" placeholder="Filter commits" value={filter} onChange={(event) => setFilter(event.target.value)} />
        <div className="tool-group">
          <ToolButton icon="terminal" label="Terminal" active={bottom === 'terminal'} onClick={() => toggleBottom('terminal')} />
          <ToolButton icon="code" label="VS Code" onClick={() => openInEditor(repo)} />
          <ToolButton icon="globe" label="GitLab" title="Open this repository in the browser" disabled={remotes.length === 0} onClick={() => openOnWeb(repo)} />
          <ToolButton icon="history" label="Reflog" active={bottom === 'reflog'} onClick={() => toggleBottom('reflog')} />
        </div>
      </div>
      <OperationBanner />
      <main className="workspace" style={{ gridTemplateColumns: `${leftWidth}px 4px minmax(0, 1fr) 4px ${rightWidth}px` }}>
        <Sidebar />
        <Splitter axis="x" onDelta={(delta) => setLeftWidth((width) => width + delta)} />
        <div className="center">
          {view.kind === 'graph' && <GraphView filter={filter} />}
          {view.kind === 'diff' && <DiffView />}
          {view.kind === 'conflict' && <ConflictView path={view.path} />}
          {view.kind === 'blame' && <BlameView path={view.path} />}
          {view.kind === 'history' && <HistoryView path={view.path} />}
        </div>
        <Splitter axis="x" onDelta={(delta) => setRightWidth((width) => width - delta)} />
        <DetailsPanel />
      </main>
      {bottom && (
        <>
          <Splitter axis="y" onDelta={(delta) => setBottomHeight((height) => height - delta)} />
          <div className="bottom" style={{ height: bottomHeight }}>{bottom === 'terminal' ? <Terminal cwd={repo} /> : <ReflogPanel />}</div>
        </>
      )}
    </div>
  )
}
