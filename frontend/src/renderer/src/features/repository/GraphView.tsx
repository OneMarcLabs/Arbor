import { useMemo, useState } from 'react'
import type { Commit, GraphRow } from '../../../../shared/types'
import { api, rpc } from '../../api'
import { openMenu } from '../../components/Overlays'
import { useRepository } from '../../stores/repository'
import { useUi, type MenuItem } from '../../stores/ui'
import { formatTime, shortHash } from './format'
import { refLabel, splitRefs } from './refs'

const ROW_HEIGHT = 30
const LANE_WIDTH = 18
const VISIBLE_ROWS = 80
const LANE_COLORS = ['#3794ff', '#c586c0', '#73c991', '#d18616', '#f14c4c', '#4ec9b0', '#cca700', '#b180d7']

const laneColor = (lane: number) => LANE_COLORS[lane % LANE_COLORS.length]
const laneX = (lane: number) => lane * LANE_WIDTH + LANE_WIDTH / 2

function Edge({ from, to, top }: { from: number; to: number; top: boolean }) {
  const startY = top ? 0 : ROW_HEIGHT / 2
  const endY = top ? ROW_HEIGHT / 2 : ROW_HEIGHT
  const middleY = (startY + endY) / 2
  return <path d={`M${laneX(from)} ${startY} C${laneX(from)} ${middleY} ${laneX(to)} ${middleY} ${laneX(to)} ${endY}`} stroke={laneColor(Math.max(from, to))} strokeWidth={2} fill="none" />
}

function RefChip({ name }: { name: string }) {
  const isHead = name.startsWith('HEAD')
  const isTag = name.startsWith('tag: ')
  const label = refLabel(name)
  return <span className={`chip ${isHead ? 'chip-head' : isTag ? 'chip-tag' : ''}`} title={label}>{label}</span>
}

/** One ref and a count of the others, so a commit with many branches and tags never cuts them off unseen. */
function RefCell({ refs }: { refs: string[] }) {
  const { shown, hidden } = splitRefs(refs)
  return (
    <span className="col-refs refs" title={refs.length > 1 ? refs.map(refLabel).join('\n') : undefined}>
      {shown && <RefChip name={shown} />}
      {hidden.length > 0 && <span className="chip chip-more">+{hidden.length}</span>}
    </span>
  )
}

function commitMenu(commit: Commit): MenuItem[] {
  const { run } = useRepository.getState()
  const { ask, confirm } = useUi.getState()
  const hash = commit.hash
  const reset = (mode: 'soft' | 'mixed' | 'hard') => async () => {
    if (mode === 'hard' && !(await confirm('Hard reset', `All uncommitted changes will be lost. Reset to ${shortHash(hash)}?`, 'Reset'))) return
    await run((repo) => rpc('ResetBranch', { repo, target: hash, mode }))
  }

  return [
    { label: 'Check out this commit', run: () => void run((repo) => rpc('DetachHead', { repo, target: hash })) },
    {
      label: 'Create branch here',
      run: async () => {
        const values = await ask({ title: 'Create branch', fields: [{ name: 'name', label: 'Branch name' }], confirmLabel: 'Create' })
        if (values) await run((repo) => rpc('CreateBranch', { repo, name: values.name, start: hash, switchTo: true }))
      }
    },
    {
      label: 'Create tag here',
      run: async () => {
        const values = await ask({ title: 'Create tag', fields: [{ name: 'name', label: 'Tag name' }, { name: 'message', label: 'Message', hint: 'Optional. Creates an annotated tag.' }], confirmLabel: 'Create' })
        if (values) await run((repo) => rpc('CreateTag', { repo, name: values.name, target: hash, message: values.message || null }))
      }
    },
    { label: 'Cherry-pick', run: () => void run((repo) => rpc('CherryPick', { repo, hash })) },
    { label: 'Revert', run: () => void run((repo) => rpc('RevertCommit', { repo, hash })) },
    { label: 'Reset current branch (soft)', run: reset('soft') },
    { label: 'Reset current branch (mixed)', run: reset('mixed') },
    { label: 'Reset current branch (hard)', danger: true, run: reset('hard') },
    { label: 'Copy commit hash', run: () => void api.copy(hash) }
  ]
}

export function GraphView({ filter }: { filter: string }) {
  const rows = useRepository((s) => s.snapshot.rows)
  const selectedHash = useRepository((s) => s.selectedHash)
  const patch = useRepository((s) => s.patch)
  const [scrollTop, setScrollTop] = useState(0)
  const graphWidth = useMemo(() => Math.max(4, ...rows.map((row) => row.width)) * LANE_WIDTH, [rows])
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 10)
  const needle = filter.toLowerCase()
  const matches = (row: GraphRow) => !needle || [row.commit.subject, row.commit.authorName, row.commit.hash].some((text) => text.toLowerCase().includes(needle))

  if (rows.length === 0) return <div className="empty">No commits yet.</div>

  return (
    <div className="graph">
      <div className="graph-head">
        <span className="col-refs">Branch / tag</span>
        <span style={{ width: graphWidth }} className="col-lanes">Graph</span>
        <span className="col-subject">Commit message</span>
        <span className="col-author">Author</span>
        <span className="col-date">Date</span>
        <span className="col-hash">SHA</span>
      </div>
      <div className="graph-body" onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
        <div style={{ height: rows.length * ROW_HEIGHT, position: 'relative' }}>
          {rows.slice(start, start + VISIBLE_ROWS).map((row, offset) => (
            <div
              key={row.commit.hash}
              className={`row ${row.commit.hash === selectedHash ? 'selected' : ''} ${matches(row) ? '' : 'dim'}`}
              style={{ top: (start + offset) * ROW_HEIGHT, height: ROW_HEIGHT }}
              onClick={() => patch({ selectedHash: row.commit.hash, selectedFile: null, view: { kind: 'graph' } })}
              onContextMenu={(event) => openMenu(event, commitMenu(row.commit))}
            >
              <RefCell refs={row.commit.refs} />
              <svg width={graphWidth} height={ROW_HEIGHT} className="lanes">
                {row.topEdges.map((edge, i) => (
                  <Edge key={`t${i}`} from={edge.fromLane} to={edge.toLane} top />
                ))}
                {row.bottomEdges.map((edge, i) => (
                  <Edge key={`b${i}`} from={edge.fromLane} to={edge.toLane} top={false} />
                ))}
                <circle cx={laneX(row.lane)} cy={ROW_HEIGHT / 2} r={row.commit.parents.length > 1 ? 4 : 6} fill={laneColor(row.lane)} stroke="var(--bg)" strokeWidth={2} />
              </svg>
              <span className="col-subject subject">{row.commit.subject}</span>
              <span className="col-author author">{row.commit.authorName}</span>
              <span className="col-date author">{formatTime(row.commit.authorTime)}</span>
              <span className="col-hash hash">{shortHash(row.commit.hash)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
