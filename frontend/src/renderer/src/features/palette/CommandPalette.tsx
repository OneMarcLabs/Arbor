import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { rpc } from '../../api'
import { useRepository } from '../../stores/repository'
import { useWorkspaces } from '../../stores/workspaces'
import { fetchCurrent, fileManagerLabel, openInEditor, openOnWeb, pullCurrent, pushCurrent, showInFileManager } from '../repository/actions'
import { currentBranch, isWorkBranch, openMergeRequest, pushBranch } from '../repository/mergeRequest'
import { baseName } from '../repository/format'
import { fuzzyScore } from './fuzzy'

const MAX_RESULTS = 50

export type Page = 'workspaces' | 'accounts' | 'settings'

interface Command {
  id: string
  section: string
  title: string
  hint?: string
  run: () => void
}

function buildCommands(navigate: (page: Page) => void, toggleTheme: () => void, openAbout: () => void, openChangelog: () => void): Command[] {
  const repository = useRepository.getState()
  const { workspaces, select } = useWorkspaces.getState()
  const commands: Command[] = []
  const repo = repository.repo

  if (repo) {
    commands.push(
      { id: 'fetch', section: 'Repository', title: 'Fetch', run: () => void fetchCurrent() },
      { id: 'pull', section: 'Repository', title: 'Pull', run: () => void pullCurrent() },
      { id: 'push', section: 'Repository', title: 'Push', run: pushCurrent },
      { id: 'terminal', section: 'Repository', title: 'Toggle terminal', run: () => repository.toggleBottom('terminal') },
      { id: 'reflog', section: 'Repository', title: 'Toggle reflog', run: () => repository.toggleBottom('reflog') },
      { id: 'editor', section: 'Repository', title: 'Open in VS Code', run: () => openInEditor(repo) },
      { id: 'folder', section: 'Repository', title: fileManagerLabel, run: () => showInFileManager(repo) },
      { id: 'web', section: 'Repository', title: 'Open in GitLab', run: () => openOnWeb(repo) }
    )
    const current = currentBranch()
    if (current && isWorkBranch(current)) {
      commands.push({ id: 'push-mr', section: 'Repository', title: 'Push and open merge request', run: () => void pushBranch(current, true) })
      if (current.upstream) commands.push({ id: 'mr', section: 'Repository', title: 'Open merge request', run: () => void openMergeRequest(current) })
    }
    for (const branch of repository.snapshot.branches.filter((item) => !item.isRemote && !item.isCurrent)) {
      commands.push({ id: `branch:${branch.name}`, section: 'Branches', title: `Switch to ${branch.name}`, run: () => void repository.run((cwd) => rpc('SwitchBranch', { repo: cwd, name: branch.name })) })
    }
  }

  commands.push(
    { id: 'page:workspaces', section: 'Go to', title: 'Workspaces', run: () => navigate('workspaces') },
    { id: 'page:accounts', section: 'Go to', title: 'Accounts', run: () => navigate('accounts') },
    { id: 'page:settings', section: 'Go to', title: 'Settings', run: () => navigate('settings') },
    { id: 'theme', section: 'Go to', title: 'Toggle light and dark theme', run: toggleTheme },
    { id: 'about', section: 'Go to', title: 'About Arbor', run: openAbout },
    { id: 'changelog', section: 'Go to', title: "What's new", run: openChangelog }
  )

  for (const workspace of workspaces) {
    commands.push({
      id: `workspace:${workspace.id}`,
      section: 'Workspaces',
      title: workspace.name,
      run: () => {
        navigate('workspaces')
        void select(workspace.id)
      }
    })
  }

  const paths = new Set(workspaces.flatMap((workspace) => workspace.groups.flatMap((group) => group.repositories)))
  for (const path of paths) {
    commands.push({ id: `repo:${path}`, section: 'Repositories', title: baseName(path), hint: path, run: () => void repository.open(path) })
  }

  return commands
}

export function CommandPalette({ onClose, navigate, toggleTheme, openAbout, openChangelog }: { onClose: () => void; navigate: (page: Page) => void; toggleTheme: () => void; openAbout: () => void; openChangelog: () => void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLUListElement>(null)
  const commands = useMemo(() => buildCommands(navigate, toggleTheme, openAbout, openChangelog), [navigate, toggleTheme, openAbout, openChangelog])

  const results = useMemo(() => {
    const scored: { command: Command; score: number }[] = []
    for (const command of commands) {
      const score = fuzzyScore(query, command.title)
      const hintScore = command.hint ? fuzzyScore(query, command.hint) : null
      const best = score ?? (hintScore === null ? null : hintScore - 1000)
      if (best !== null) scored.push({ command, score: best })
    }
    // The sort is stable, so an empty query keeps the section order.
    return scored.sort((a, b) => b.score - a.score).slice(0, MAX_RESULTS).map((item) => item.command)
  }, [commands, query])

  useEffect(() => setIndex(0), [query])

  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const execute = (command: Command | undefined) => {
    if (!command) return
    onClose()
    command.run()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose()
    else if (event.key === 'Enter') execute(results[index])
    else if (event.key === 'ArrowDown') setIndex(Math.min(results.length - 1, index + 1))
    else if (event.key === 'ArrowUp') setIndex(Math.max(0, index - 1))
    else return
    event.preventDefault()
  }

  return (
    <div className="overlay palette-overlay" onClick={onClose}>
      <div className="palette" role="dialog" aria-label="Command palette" onClick={(event) => event.stopPropagation()}>
        <input autoFocus placeholder="Search repositories, branches and actions" aria-label="Search repositories, branches and actions" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onKeyDown} />
        <ul ref={list}>
          {results.map((command, position) => (
            <li key={command.id} className={position === index ? 'active' : ''} onMouseEnter={() => setIndex(position)} onClick={() => execute(command)}>
              <span className="palette-title">{command.title}</span>
              {command.hint && <span className="palette-hint"><bdi>{command.hint}</bdi></span>}
              <span className="palette-section">{command.section}</span>
            </li>
          ))}
          {results.length === 0 && <li className="palette-empty">No matches.</li>}
        </ul>
      </div>
    </div>
  )
}
