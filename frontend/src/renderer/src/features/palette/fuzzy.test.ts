import { describe, expect, it } from 'vitest'
import { fuzzyScore } from './fuzzy'

describe('fuzzyScore', () => {
  it('matches everything for an empty query', () => expect(fuzzyScore('', 'anything')).toBe(0))

  it('ignores case', () => expect(fuzzyScore('SEC', 'security domain')).not.toBeNull())

  it('prefers substrings over scattered letters', () => {
    expect(fuzzyScore('dom', 'Security Domain')!).toBeGreaterThan(fuzzyScore('sdn', 'Security Domain')!)
  })

  it('prefers earlier and tighter matches', () => {
    expect(fuzzyScore('work', 'workflow')!).toBeGreaterThan(fuzzyScore('work', 'my workflow')!)
    expect(fuzzyScore('ab', 'a-b')!).toBeGreaterThan(fuzzyScore('ab', 'a----b')!)
  })

  it('returns null when letters are missing or out of order', () => {
    expect(fuzzyScore('xyz', 'security')).toBeNull()
    expect(fuzzyScore('ba', 'ab')).toBeNull()
  })
})
