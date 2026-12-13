import { describe, expect, it } from 'vitest'
import { byFile, type AffectedNode } from './impact'

const node = (label: string, file: string, line: number | null): AffectedNode => ({ label, relation: 'calls', file, line })

describe('byFile', () => {
  it('groups by file, the files with the most first, and orders the lines of each', () => {
    const grouped = byFile([node('b', 'src/one.ts', 40), node('x', 'src/two.ts', 3), node('a', 'src/one.ts', 7), node('c', 'src/one.ts', null)])
    expect(grouped.map((group) => group.file)).toEqual(['src/one.ts', 'src/two.ts'])
    expect(grouped[0].nodes.map((item) => item.label)).toEqual(['c', 'a', 'b'])
  })

  it('orders files with the same count by name, and has nothing for nothing', () => {
    expect(byFile([node('x', 'b.ts', 1), node('y', 'a.ts', 1)]).map((group) => group.file)).toEqual(['a.ts', 'b.ts'])
    expect(byFile([])).toEqual([])
  })
})
