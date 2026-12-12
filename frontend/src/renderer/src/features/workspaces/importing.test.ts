import { describe, expect, it } from 'vitest'
import type { Workspace } from '../../../../shared/types'
import { defaultImportGroup, notInWorkspace } from './importing'

const workspace = (...groups: string[][]): Workspace => ({
  id: 'w',
  name: 'Team',
  groups: groups.map((repositories, index) => ({ id: `g${index}`, name: `Group ${index}`, repositories })),
})

describe('notInWorkspace', () => {
  it('leaves out the repositories of every group of the workspace', () => {
    const found = ['/code/alpha', '/code/beta', '/code/gamma']
    expect(notInWorkspace(found, workspace(['/code/alpha'], ['/code/gamma']), false)).toEqual(['/code/beta'])
  })

  it('keeps everything for an empty workspace', () => {
    expect(notInWorkspace(['/code/alpha'], workspace([]), false)).toEqual(['/code/alpha'])
  })

  it('does not take a longer path for the same repository', () => {
    expect(notInWorkspace(['/code/alpha-tools'], workspace(['/code/alpha']), false)).toEqual(['/code/alpha-tools'])
  })

  it('matches Windows paths whatever the separators and the trailing one', () => {
    expect(notInWorkspace(['C:\\code\\alpha', 'C:\\code\\beta\\'], workspace(['C:/code/alpha', 'C:/code/beta']), true)).toEqual([])
  })

  it('tells case apart only where the file system does', () => {
    expect(notInWorkspace(['/code/Alpha'], workspace(['/code/alpha']), false)).toEqual(['/code/Alpha'])
    expect(notInWorkspace(['C:\\Code\\Alpha'], workspace(['c:/code/alpha']), true)).toEqual([])
  })
})

describe('defaultImportGroup', () => {
  it('uses the first group of a workspace without repositories', () => {
    expect(defaultImportGroup(workspace([], []))).toBe('g0')
  })

  it('asks for a new group in a workspace that has repositories', () => {
    expect(defaultImportGroup(workspace(['/code/alpha'], []))).toBeNull()
  })

  it('reuses the group of earlier imports', () => {
    const busy = workspace(['/code/alpha'], ['/code/beta'])
    busy.groups[1].name = 'Recently imported'
    expect(defaultImportGroup(busy)).toBe('g1')
  })
})
