import { useEffect, useState } from 'react'
import type { StatusEntry } from '../../../../shared/types'
import { rpc } from '../../api'
import { DiffText } from './DiffText'
import { openMenu } from '../../components/Overlays'
import { useRepository } from '../../stores/repository'
import { useUi, type MenuItem } from '../../stores/ui'
import { currentBranch, offerMergeRequest, pushBranch } from './mergeRequest'

function fileMenu(entry: StatusEntry): MenuItem[] {
  const { run, patch, showGraph } = useRepository.getState()
  const { confirm } = useUi.getState()
  const items: MenuItem[] = [
    { label: 'Blame', run: () => patch({ view: { kind: 'blame', path: entry.path } }) },
    { label: 'File history', run: () => patch({ view: { kind: 'history', path: entry.path } }) }
  ]
  if (entry.kind !== 'conflicted') {
    const untracked = entry.kind === 'untracked'
    items.push({
      label: untracked ? 'Delete file' : 'Discard changes',
      danger: true,
      run: async () => {
        if (!(await confirm('Discard changes', `Permanently discard changes in ${entry.path}?`, 'Discard'))) return
        await run((repo) => rpc(untracked ? 'DeleteUntrackedFiles' : 'DiscardFiles', { repo, paths: [entry.path] }))
        showGraph()
      }
    })
  }
  return items
}

function ChangesPanel() {
  const status = useRepository((s) => s.snapshot.status)
  const selectedFile = useRepository((s) => s.selectedFile)
  const { run, patch, showGraph } = useRepository.getState()
  const [summary, setSummary] = useState('')
  const [body, setBody] = useState('')
  const [amend, setAmend] = useState(false)
  const conflicted = status.entries.filter((entry) => entry.kind === 'conflicted')
  const staged = status.entries.filter((entry) => entry.kind !== 'conflicted' && entry.index !== '.')
  const unstaged = status.entries.filter((entry) => entry.kind !== 'conflicted' && entry.workTree !== '.')

  const row = (entry: StatusEntry, isStaged: boolean) => (
    <li
      key={entry.path + isStaged}
      className={selectedFile?.path === entry.path && selectedFile.staged === isStaged ? 'current' : ''}
      onClick={() => patch({ selectedFile: { path: entry.path, staged: isStaged, untracked: entry.kind === 'untracked' }, view: { kind: 'diff' } })}
      onContextMenu={(event) => openMenu(event, fileMenu(entry))}
    >
      <span className={`letter letter-${isStaged ? entry.index : entry.workTree === '?' ? 'A' : entry.workTree}`}>{isStaged ? entry.index : entry.workTree}</span>
      <span className="path">{entry.path}</span>
      <button
        onClick={(event) => {
          event.stopPropagation()
          void run((repo) => rpc(isStaged ? 'UnstageFiles' : 'StageFiles', { repo, paths: [entry.path] }))
        }}
      >
        {isStaged ? 'Unstage' : 'Stage'}
      </button>
    </li>
  )

  const hasRemote = useRepository((s) => s.snapshot.remotes.length > 0)
  const onBranch = useRepository((s) => s.snapshot.branches.some((branch) => branch.isCurrent))
  const canCommit = Boolean(summary) && (staged.length > 0 || amend)

  // An amended commit replaces one that may already be on the server, so it is never pushed from here.
  const submit = async (push: boolean) => {
    const message = body ? `${summary}\n\n${body}` : summary
    const amended = amend
    if (!(await run((repo) => rpc('CreateCommit', { repo, message, amend: amended })))) return
    setSummary('')
    setBody('')
    setAmend(false)
    showGraph()
    const branch = currentBranch()
    if (push && branch) await pushBranch(branch)
    else if (!amended) await offerMergeRequest()
  }

  return (
    <div className="changes">
      {conflicted.length > 0 && (
        <section>
          <h3>Conflicts <span className="count">{conflicted.length}</span></h3>
          <ul>
            {conflicted.map((entry) => (
              <li key={entry.path} onClick={() => patch({ view: { kind: 'conflict', path: entry.path } })}>
                <span className="letter letter-D">!</span>
                <span className="path">{entry.path}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="file-list">
        <h3>
          Unstaged <span className="count">{unstaged.length}</span>
          {unstaged.length > 0 && <button className="link" onClick={() => void run((repo) => rpc('StageFiles', { repo, paths: unstaged.map((entry) => entry.path) }))}>Stage all</button>}
        </h3>
        <ul>{unstaged.map((entry) => row(entry, false))}</ul>
      </section>
      <section className="file-list">
        <h3>
          Staged <span className="count">{staged.length}</span>
          {staged.length > 0 && <button className="link" onClick={() => void run((repo) => rpc('UnstageFiles', { repo, paths: staged.map((entry) => entry.path) }))}>Unstage all</button>}
        </h3>
        <ul>{staged.map((entry) => row(entry, true))}</ul>
      </section>
      <div className="composer">
        <input placeholder="Summary" value={summary} onChange={(event) => setSummary(event.target.value)} />
        <textarea placeholder="Description" value={body} onChange={(event) => setBody(event.target.value)} rows={3} />
        <label>
          <input type="checkbox" checked={amend} onChange={(event) => setAmend(event.target.checked)} /> Amend previous commit
        </label>
        <div className="composer-actions">
          <button className="primary" disabled={!canCommit} onClick={() => void submit(false)}>
            Commit
          </button>
          <button disabled={!canCommit || amend || !hasRemote || !onBranch} title={amend ? 'An amended commit is not pushed from here; use force push on the branch.' : undefined} onClick={() => void submit(true)}>
            Commit & push
          </button>
        </div>
      </div>
    </div>
  )
}

function CommitPanel({ hash }: { hash: string }) {
  const repo = useRepository((s) => s.repo)!
  const patch = useRepository((s) => s.patch)
  const [text, setText] = useState('')

  useEffect(() => {
    let current = true
    setText('')
    void rpc<string>('ShowCommit', { repo, hash }).then((output) => current && setText(output))
    return () => {
      current = false
    }
  }, [repo, hash])

  return (
    <div className="commit-panel">
      <button className="link" onClick={() => patch({ selectedHash: null })}>Back to working tree</button>
      <DiffText text={text} />
    </div>
  )
}

export function DetailsPanel() {
  const selectedHash = useRepository((s) => s.selectedHash)
  const view = useRepository((s) => s.view)
  const showGraph = useRepository((s) => s.showGraph)

  return (
    <div className="details">
      {view.kind !== 'graph' && <button className="link" onClick={showGraph}>Back to graph</button>}
      {selectedHash ? <CommitPanel hash={selectedHash} /> : <ChangesPanel />}
    </div>
  )
}
