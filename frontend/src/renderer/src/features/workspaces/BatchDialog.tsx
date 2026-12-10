import { useEffect, useMemo, useState } from 'react'
import type { BatchAction, BatchPlanItem } from '../../../../shared/types'
import { VirtualList } from '../../components/VirtualList'
import { useWorkspaces, type BatchRun } from '../../stores/workspaces'

const ROW_HEIGHT = 26

const ACTION_LABELS: Record<BatchAction, string> = {
  fetch: 'Fetch',
  pull: 'Pull (fast-forward only)',
  push: 'Push',
  'switch-branch': 'Switch branch',
  'create-branch': 'New branch',
  stash: 'Stash',
  'stash-pop': 'Pop stash'
}

function stateOf(batch: BatchRun, item: BatchPlanItem): string {
  const live = batch.items[item.repo]
  if (live) return live.state
  if (!item.run) return 'skipped'
  return batch.phase === 'preview' ? 'will run' : 'queued'
}

function messageOf(batch: BatchRun, item: BatchPlanItem): string {
  return batch.items[item.repo]?.message ?? item.skipReason ?? ''
}

function summarise(batch: BatchRun): string {
  const states = batch.plan.map((item) => stateOf(batch, item))
  const count = (state: string) => states.filter((value) => value === state).length
  if (batch.phase === 'preview') return `${count('will run')} of ${states.length} repositories will run.`
  const finished = [`${count('succeeded')} succeeded`, `${count('failed')} failed`, `${count('skipped')} skipped`]
  if (batch.phase === 'running') return `${count('running')} active, ${count('queued')} queued. ${finished.join(', ')}.`
  const cancelled = count('cancelled')
  return `Finished: ${finished.join(', ')}${cancelled ? `, ${cancelled} cancelled` : ''}.`
}

/**
 * The preview asks for a decision, so it is modal. A running batch can be sent to the
 * background (the status bar brings it back), so a long batch never holds the app.
 */
export function BatchDialog() {
  const batch = useWorkspaces((s) => s.batch)!
  const { runBatch, cancelBatch, closeBatch, hideBatch } = useWorkspaces.getState()
  const [chosen, setChosen] = useState<string | null>(null)
  const previewing = batch.phase === 'preview'
  const runnable = batch.plan.filter((item) => item.run).length

  // Failures come first once finished, so they are not lost in a long list.
  const rows = useMemo(() => {
    if (batch.phase !== 'done') return batch.plan
    const rank = (item: BatchPlanItem) => (batch.items[item.repo]?.state === 'failed' ? 0 : 1)
    return [...batch.plan].sort((a, b) => rank(a) - rank(b))
  }, [batch.phase, batch.plan, batch.items])

  const firstFailure = batch.phase === 'done' ? batch.plan.find((item) => batch.items[item.repo]?.state === 'failed') : undefined
  const detail = batch.plan.find((item) => item.repo === chosen) ?? firstFailure
  const detailMessage = detail ? messageOf(batch, detail) : ''
  // Escape and a click outside never lose a decision: they cancel a preview, background a run and close a result.
  const dismiss = batch.phase === 'running' ? hideBatch : closeBatch

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && dismiss()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dismiss])

  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && dismiss()}>
      <div className="dialog batch-dialog" role="dialog" aria-modal="true" aria-labelledby="batch-title">
        <h2 id="batch-title">{ACTION_LABELS[batch.action]}{batch.branch ? `: ${batch.branch}` : ''}</h2>
        <p className="muted">{summarise(batch)}</p>
        <VirtualList
          items={rows}
          rowHeight={ROW_HEIGHT}
          className="batch-list"
          itemKey={(item) => item.repo}
          renderItem={(item) => {
            const state = stateOf(batch, item)
            return (
              <div className={`batch-row state-${state.replace(' ', '-')} ${detail?.repo === item.repo ? 'chosen' : ''}`} onClick={() => setChosen(item.repo)}>
                <span className="batch-repo" title={item.repo}>{item.repo.split('/').pop()}</span>
                <span className="batch-state">{state}</span>
                <span className="batch-message">{messageOf(batch, item)}</span>
              </div>
            )
          }}
        />
        {detail && detailMessage && (
          <div className="batch-detail">
            <strong title={detail.repo}>{detail.repo.split('/').pop()}</strong>
            <pre>{detailMessage}</pre>
          </div>
        )}
        <div className="actions">
          {previewing && <button onClick={closeBatch}>Cancel</button>}
          {previewing && <button className="primary" autoFocus disabled={runnable === 0} onClick={() => void runBatch()}>Run on {runnable}</button>}
          {batch.phase === 'running' && <button className="danger" onClick={cancelBatch}>Stop</button>}
          {batch.phase === 'running' && <button className="primary" autoFocus onClick={hideBatch}>Run in background</button>}
          {batch.phase === 'done' && <button className="primary" autoFocus onClick={closeBatch}>Close</button>}
        </div>
      </div>
    </div>
  )
}
