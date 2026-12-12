import { describe, expect, it } from 'vitest'
import type { RepoOverview, Workspace } from '../../../../shared/types'
import { attentionRank, buildListing, collapseAll, byName, parentOf, countByFilter, moveFocus, parentGroupIndex, repositoriesBetween, type ListingOptions } from './listing'

function overview(path: string, partial: Partial<RepoOverview> = {}): RepoOverview {
  return { path, name: path, branch: 'main', detachedAt: null, upstream: 'origin/main', ahead: 0, behind: 0, staged: 0, unstaged: 0, untracked: 0, conflicted: 0, operation: null, error: null, ...partial }
}

const workspace: Workspace = {
  id: 'w',
  name: 'W',
  groups: [
    { id: 'g1', name: 'Apps', repositories: ['/r/zeta', '/r/alpha'] },
    { id: 'g2', name: 'Billing', repositories: ['/r/beta'] },
    { id: 'g3', name: 'Common', repositories: [] }
  ]
}

const overviews = {
  '/r/zeta': overview('/r/zeta', { behind: 2 }),
  '/r/alpha': overview('/r/alpha'),
  '/r/beta': overview('/r/beta', { unstaged: 1, branch: 'feature/login' })
}

const options = (partial: Partial<ListingOptions> = {}): ListingOptions => ({ search: '', filter: 'all', sort: 'name', collapsed: [], ...partial })

describe('buildListing', () => {
  it('sorts by name within groups and shows empty groups when not filtering', () => {
    const listing = buildListing(workspace, overviews, options())
    expect(listing.visible).toEqual(['/r/alpha', '/r/zeta', '/r/beta'])
    expect(listing.items.at(-1)).toEqual({ kind: 'empty', groupId: 'g3' })
  })

  it('sorts the groups by name too, and keeps their stored order when sorting by attention', () => {
    const unsorted: Workspace = { ...workspace, groups: [workspace.groups[2], { ...workspace.groups[0], name: 'Component 10' }, { ...workspace.groups[1], name: 'component 2' }] }
    const groupNames = (sort: ListingOptions['sort']) => buildListing(unsorted, overviews, options({ sort })).items.flatMap((item) => (item.kind === 'group' ? [item.group.name] : []))
    expect(groupNames('name')).toEqual(['Common', 'component 2', 'Component 10'])
    expect(groupNames('attention')).toEqual(['Common', 'Component 10', 'component 2'])
  })

  it('sorts names naturally and ignores case', () => {
    const names = ['Component 10', 'component 2', 'Billing', 'Component 1']
    expect([...names].sort(byName)).toEqual(['Billing', 'Component 1', 'component 2', 'Component 10'])
  })

  it('puts repositories needing attention first', () => {
    expect(buildListing(workspace, overviews, options({ sort: 'attention' })).visible.slice(0, 2)).toEqual(['/r/zeta', '/r/alpha'])
  })

  it('hides groups with no match while filtering', () => {
    const listing = buildListing(workspace, overviews, options({ filter: 'behind' }))
    expect(listing.visible).toEqual(['/r/zeta'])
    expect(listing.items.filter((item) => item.kind === 'group')).toHaveLength(1)
  })

  it('searches paths and branches', () => {
    expect(buildListing(workspace, overviews, options({ search: 'LOGIN' })).visible).toEqual(['/r/beta'])
    expect(buildListing(workspace, overviews, options({ search: 'alph' })).visible).toEqual(['/r/alpha'])
  })

  it('excludes collapsed groups from the visible set but keeps their matches', () => {
    const listing = buildListing(workspace, overviews, options({ collapsed: ['g1'] }))
    expect(listing.visible).toEqual(['/r/beta'])
    expect(listing.items[0]).toMatchObject({ kind: 'group', collapsed: true, matching: ['/r/alpha', '/r/zeta'] })
  })

  it('never matches a specific filter before the overview has loaded', () => {
    expect(buildListing(workspace, {}, options({ filter: 'changes' })).visible).toEqual([])
  })
})

describe('summaries', () => {
  it('counts each filter', () => {
    expect(countByFilter(['/r/zeta', '/r/alpha', '/r/beta'], overviews)).toMatchObject({ all: 3, behind: 1, changes: 1, ahead: 0 })
  })

  it('ranks errors before everything else', () => {
    expect(attentionRank(overview('/r', { error: 'x' }))).toBeLessThan(attentionRank(overview('/r', { conflicted: 1 })))
    expect(attentionRank(overview('/r', { behind: 1 }))).toBeLessThan(attentionRank(overview('/r')))
  })
})

describe('keyboard focus', () => {
  // [0] One, [1] alpha, [2] zeta, [3] Two, [4] beta, [5] Empty, [6] placeholder
  const items = buildListing(workspace, overviews, options()).items

  it('moves through groups and repositories and stops at both ends', () => {
    expect(moveFocus(items, 0, 'ArrowDown', 5)).toBe(1)
    expect(moveFocus(items, 2, 'ArrowDown', 5)).toBe(3)
    expect(moveFocus(items, 0, 'ArrowUp', 5)).toBe(0)
    expect(moveFocus(items, 5, 'ArrowDown', 5)).toBe(5)
  })

  it('never focuses the placeholder of an empty group', () => {
    expect(moveFocus(items, 5, 'End', 5)).toBe(5)
    expect(moveFocus(items, 0, 'PageDown', 100)).toBe(5)
  })

  it('starts at the top going down and at the bottom going up when nothing is focused', () => {
    expect(moveFocus(items, -1, 'ArrowDown', 5)).toBe(0)
    expect(moveFocus(items, -1, 'ArrowUp', 5)).toBe(5)
    expect(moveFocus([], -1, 'ArrowDown', 5)).toBe(-1)
  })

  it('pages by the given size', () => {
    expect(moveFocus(items, 0, 'PageDown', 2)).toBe(2)
    expect(moveFocus(items, 4, 'PageUp', 2)).toBe(2)
  })

  it('finds the group a repository belongs to', () => {
    expect(parentGroupIndex(items, 2)).toBe(0)
    expect(parentGroupIndex(items, 4)).toBe(3)
    expect(parentGroupIndex(items, 0)).toBe(-1)
  })

  it('collects the repositories of a range in either direction, skipping headers', () => {
    expect(repositoriesBetween(items, 1, 4)).toEqual(['/r/alpha', '/r/zeta', '/r/beta'])
    expect(repositoriesBetween(items, 4, 2)).toEqual(['/r/zeta', '/r/beta'])
    expect(repositoriesBetween(items, 0, 0)).toEqual([])
    expect(repositoriesBetween(items, 2, 2)).toEqual(['/r/zeta'])
  })
})

describe('parentOf', () => {
  it('gives the folder that holds a repository on Linux and Windows', () => {
    expect(parentOf('/work/platform/Services/Billing')).toBe('/work/platform/Services')
    expect(parentOf('C:\\work\\platform\\Billing')).toBe('C:\\work\\platform')
    expect(parentOf('/repo')).toBe('/repo')
  })
})

describe('collapseAll', () => {
  it('collapses every group of the workspace and keeps the ones of other workspaces', () => {
    expect(collapseAll(['other', 'g1'], ['g1', 'g2'], true)).toEqual(['other', 'g1', 'g2'])
  })

  it('expands every group of the workspace and keeps the ones of other workspaces', () => {
    expect(collapseAll(['other', 'g1', 'g2'], ['g1', 'g2'], false)).toEqual(['other'])
  })
})
