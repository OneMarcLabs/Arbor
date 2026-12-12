import type { ReactNode } from 'react'
import type { Branch } from '../../../../shared/types'
import { rpc } from '../../api'
import { openMenu } from '../../components/Overlays'
import { useRepository } from '../../stores/repository'
import { useUi, type MenuItem } from '../../stores/ui'
import { shortHash } from './format'
import { isWorkBranch, openMergeRequest, pushBranch } from './mergeRequest'

function remoteOf(branch: Branch): string | undefined {
  return branch.upstream?.split('/')[0] ?? useRepository.getState().snapshot.remotes[0]?.name
}

function branchMenu(branch: Branch): MenuItem[] {
  const { run, snapshot } = useRepository.getState()
  const { ask, confirm } = useUi.getState()
  const head = snapshot.status.head ?? 'HEAD'
  const items: MenuItem[] = []

  if (!branch.isCurrent) {
    items.push(
      { label: 'Check out', run: () => void run((repo) => (branch.isRemote ? rpc('DetachHead', { repo, target: branch.name }) : rpc('SwitchBranch', { repo, name: branch.name }))) },
      { label: `Merge into ${head}`, run: () => void run((repo) => rpc('MergeBranch', { repo, name: branch.name, noFastForward: false })) },
      { label: `Rebase ${head} onto this`, run: () => void run((repo) => rpc('RebaseOnto', { repo, onto: branch.name })) }
    )
  }

  if (branch.isRemote) return items

  items.push(
    {
      label: 'Rename',
      run: async () => {
        const values = await ask({ title: 'Rename branch', fields: [{ name: 'name', label: 'New name', initial: branch.name }], confirmLabel: 'Rename' })
        if (values) await run((repo) => rpc('RenameBranch', { repo, from: branch.name, to: values.name }))
      }
    },
    { label: 'Push', run: () => void pushBranch(branch) },
    {
      label: 'Force push (with lease)',
      danger: true,
      run: async () => {
        const remote = remoteOf(branch)
        if (remote && (await confirm('Force push', `Overwrite ${branch.name} on ${remote}?`, 'Force push'))) {
          await run((repo) => rpc('PushBranch', { repo, remote, branch: branch.name, forceWithLease: true, setUpstream: false }))
        }
      }
    },
    ...(isWorkBranch(branch) ? [{ label: 'Push and open merge request', run: () => void pushBranch(branch, true) }] : []),
    ...(branch.upstream ? [{ label: 'Open merge request', run: () => void openMergeRequest(branch) }] : []),
    {
      label: 'Add worktree',
      run: async () => {
        const values = await ask({ title: 'Add worktree', fields: [{ name: 'path', label: 'Absolute path' }], confirmLabel: 'Add' })
        if (values) await run((repo) => rpc('AddWorktree', { repo, path: values.path, branch: branch.name }))
      }
    }
  )

  if (!branch.isCurrent) {
    items.push({
      label: 'Delete',
      danger: true,
      run: async () => {
        if (await confirm('Delete branch', `Delete ${branch.name}, even if it is not merged?`, 'Delete')) await run((repo) => rpc('DeleteBranch', { repo, name: branch.name, force: true }))
      }
    })
  }

  return items
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section>
      <h3>
        {title} <span className="count">{count}</span>
      </h3>
      {children}
    </section>
  )
}

/** A submodule is a repository of its own, so it opens in a tab like any other. */
function openSubmodule(path: string): void {
  const { repo, open } = useRepository.getState()
  if (repo) void open(`${repo.replace(/[\\/]+$/, '')}/${path}`)
}

export function Sidebar() {
  const snapshot = useRepository((s) => s.snapshot)
  const run = useRepository((s) => s.run)
  const ask = useUi((s) => s.ask)
  const local = snapshot.branches.filter((branch) => !branch.isRemote)
  const remote = snapshot.branches.filter((branch) => branch.isRemote)

  const branchItem = (branch: Branch) => (
    <li
      key={branch.fullRef}
      className={branch.isCurrent ? 'current' : ''}
      onDoubleClick={() => !branch.isRemote && !branch.isCurrent && void run((repo) => rpc('SwitchBranch', { repo, name: branch.name }))}
      onContextMenu={(event) => openMenu(event, branchMenu(branch))}
    >
      {branch.name}
    </li>
  )

  return (
    <aside className="sidebar">
      <Section title="Local" count={local.length}>
        <ul>{local.map(branchItem)}</ul>
      </Section>
      <Section title="Remote" count={remote.length}>
        <ul>{remote.map(branchItem)}</ul>
      </Section>
      <Section title="Remotes" count={snapshot.remotes.length}>
        <ul>
          {snapshot.remotes.map((item) => (
            <li key={item.name} title={item.url} onContextMenu={(event) => openMenu(event, [{ label: 'Remove remote', danger: true, run: () => void run((repo) => rpc('RemoveRemote', { repo, name: item.name })) }])}>
              {item.name}
            </li>
          ))}
        </ul>
        <button
          className="link"
          onClick={async () => {
            const values = await ask({ title: 'Add remote', fields: [{ name: 'name', label: 'Name', initial: 'origin' }, { name: 'url', label: 'URL' }], confirmLabel: 'Add' })
            if (values) await run((repo) => rpc('AddRemote', { repo, name: values.name, url: values.url }))
          }}
        >
          Add remote
        </button>
      </Section>
      <Section title="Tags" count={snapshot.tags.length}>
        <ul>
          {snapshot.tags.map((tag) => (
            <li key={tag.name} onContextMenu={(event) => openMenu(event, [{ label: 'Delete tag', danger: true, run: () => void run((repo) => rpc('DeleteTag', { repo, name: tag.name })) }])}>
              {tag.name}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Stashes" count={snapshot.stashes.length}>
        <ul>
          {snapshot.stashes.map((stash) => (
            <li
              key={stash.ref}
              title={stash.subject}
              onContextMenu={(event) =>
                openMenu(event, [
                  { label: 'Apply', run: () => void run((repo) => rpc('ApplyStash', { repo, stash: stash.ref })) },
                  { label: 'Pop', run: () => void run((repo) => rpc('PopStash', { repo, stash: stash.ref })) },
                  { label: 'Drop', danger: true, run: () => void run((repo) => rpc('DropStash', { repo, stash: stash.ref })) }
                ])
              }
            >
              {stash.subject}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Worktrees" count={snapshot.worktrees.length}>
        <ul>
          {snapshot.worktrees.map((worktree, index) => (
            <li key={worktree.path} title={worktree.path} onContextMenu={(event) => index > 0 && openMenu(event, [{ label: 'Remove worktree', danger: true, run: () => void run((repo) => rpc('RemoveWorktree', { repo, path: worktree.path })) }])}>
              {worktree.branch ?? shortHash(worktree.head ?? '')}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Submodules" count={snapshot.submodules.length}>
        <ul>
          {snapshot.submodules.map((submodule) => (
            <li
              key={submodule.path}
              title={submodule.state}
              onDoubleClick={() => submodule.state !== 'uninitialized' && openSubmodule(submodule.path)}
              onContextMenu={(event) => submodule.state !== 'uninitialized' && openMenu(event, [{ label: 'Open', run: () => openSubmodule(submodule.path) }])}
            >
              {submodule.path}
            </li>
          ))}
        </ul>
        {snapshot.submodules.length > 0 && (
          <button className="link" onClick={() => void run((repo) => rpc('UpdateSubmodules', { repo }))}>
            Update all
          </button>
        )}
      </Section>
    </aside>
  )
}
