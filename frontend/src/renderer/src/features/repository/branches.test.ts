import { describe, expect, it } from 'vitest'
import { isWorkBranch } from './branches'

describe('isWorkBranch', () => {
  it('accepts feature and fix branches', () => {
    for (const name of ['feat/merge-request', 'fix/prune', 'topic', 'release/1.2']) expect(isWorkBranch({ name, isRemote: false })).toBe(true)
  })

  it('leaves out mainline branches and remote branches', () => {
    for (const name of ['main', 'master', 'develop', 'trunk']) expect(isWorkBranch({ name, isRemote: false })).toBe(false)
    expect(isWorkBranch({ name: 'origin/feat/x', isRemote: true })).toBe(false)
  })
})
