import { useEffect, useMemo, useState } from 'react'
import { hunkPatch, parsePatch } from '../../../../shared/patch'
import type { BlameLine, Commit, ConflictDetails, ReflogEntry } from '../../../../shared/types'
import { errorMessage, rpc } from '../../api'
import { useRepository } from '../../stores/repository'
import { DiffText } from './DiffText'
import { formatTime, shortHash } from './format'

export function DiffView() {
  const repo = useRepository((s) => s.repo)
  const selectedFile = useRepository((s) => s.selectedFile)
  const snapshot = useRepository((s) => s.snapshot)
  const run = useRepository((s) => s.run)
  const [diff, setDiff] = useState('')

  useEffect(() => {
    if (!repo || !selectedFile) return
    let current = true
    void rpc<string>('GetFileDiff', { repo, path: selectedFile.path, staged: selectedFile.staged, untracked: selectedFile.untracked }).then((output) => current && setDiff(output))
    return () => {
      current = false
    }
  }, [repo, selectedFile, snapshot])

  const patch = useMemo(() => parsePatch(diff), [diff])
  if (!selectedFile) return null

  return (
    <div className="pane">
      <h2>{selectedFile.path}</h2>
      {patch.hunks.length === 0 && <div className="empty">No textual changes.</div>}
      {patch.hunks.map((hunk, index) => (
        <div className="hunk" key={hunk.header + index}>
          <div className="hunk-bar">
            <code>{hunk.header}</code>
            {!selectedFile.untracked && (
              <button onClick={() => void run((cwd) => rpc('StagePatch', { repo: cwd, patch: hunkPatch(patch, index), reverse: selectedFile.staged }))}>
                {selectedFile.staged ? 'Unstage hunk' : 'Stage hunk'}
              </button>
            )}
          </div>
          <DiffText text={hunk.lines.join('\n')} />
        </div>
      ))}
    </div>
  )
}

export function ConflictView({ path }: { path: string }) {
  const repo = useRepository((s) => s.repo)
  const run = useRepository((s) => s.run)
  const showGraph = useRepository((s) => s.showGraph)
  const [sides, setSides] = useState({ ours: '', theirs: '' })
  const [result, setResult] = useState('')

  useEffect(() => {
    if (!repo) return
    void rpc<ConflictDetails>('GetConflict', { repo, path }).then((details) => {
      setSides({ ours: details.ours, theirs: details.theirs })
      setResult(details.merged)
    })
  }, [repo, path])

  const save = async () => {
    if (await run((cwd) => rpc('SaveConflictResolution', { repo: cwd, path, content: result }))) showGraph()
  }

  return (
    <div className="pane conflict">
      <h2>Resolve {path}</h2>
      <div className="sides">
        <div>
          <div className="hunk-bar">
            <strong>Ours</strong>
            <button onClick={() => setResult(sides.ours)}>Use ours</button>
          </div>
          <pre className="diff">{sides.ours}</pre>
        </div>
        <div>
          <div className="hunk-bar">
            <strong>Theirs</strong>
            <button onClick={() => setResult(sides.theirs)}>Use theirs</button>
          </div>
          <pre className="diff">{sides.theirs}</pre>
        </div>
      </div>
      <div className="hunk-bar">
        <strong>Result</strong>
        <button className="primary" onClick={() => void save()}>Save and mark resolved</button>
      </div>
      <textarea className="result" value={result} onChange={(event) => setResult(event.target.value)} spellCheck={false} />
    </div>
  )
}

export function BlameView({ path }: { path: string }) {
  const repo = useRepository((s) => s.repo)
  const [lines, setLines] = useState<BlameLine[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    rpc<BlameLine[]>('GetBlame', { repo, path }).then(setLines, (failure) => setError(errorMessage(failure)))
  }, [repo, path])

  return (
    <div className="pane">
      <h2>Blame: {path}</h2>
      {error && <div className="empty">{error}</div>}
      <table className="blame">
        <tbody>
          {lines.map((line) => (
            <tr key={line.line}>
              <td className="hash">{shortHash(line.hash)}</td>
              <td className="author">{line.author}</td>
              <td className="hash">{line.line}</td>
              <td><code>{line.content}</code></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function HistoryView({ path }: { path: string }) {
  const repo = useRepository((s) => s.repo)
  const patch = useRepository((s) => s.patch)
  const [commits, setCommits] = useState<Commit[]>([])

  useEffect(() => {
    void rpc<Commit[]>('GetFileHistory', { repo, path }).then(setCommits)
  }, [repo, path])

  return (
    <div className="pane">
      <h2>History: {path}</h2>
      <ul className="plain">
        {commits.map((commit) => (
          <li key={commit.hash} onClick={() => patch({ selectedHash: commit.hash })}>
            <span className="hash">{shortHash(commit.hash)}</span> {commit.subject} <span className="author">{commit.authorName}, {formatTime(commit.authorTime)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ReflogPanel() {
  const repo = useRepository((s) => s.repo)
  const snapshot = useRepository((s) => s.snapshot)
  const [entries, setEntries] = useState<ReflogEntry[]>([])

  useEffect(() => {
    void rpc<ReflogEntry[]>('GetReflog', { repo }).then(setEntries)
  }, [repo, snapshot])

  return (
    <ul className="plain reflog">
      {entries.map((entry) => (
        <li key={entry.selector}>
          <span className="hash">{shortHash(entry.hash)}</span> {entry.selector} {entry.subject}
        </li>
      ))}
    </ul>
  )
}
