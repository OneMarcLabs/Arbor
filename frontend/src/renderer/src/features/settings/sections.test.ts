import { describe, expect, it } from 'vitest'
import { parseCollapsed, toggleSection } from './sections'

describe('toggleSection', () => {
  it('closes an open section and opens a closed one', () => {
    expect(toggleSection([], 'terminal')).toEqual(['terminal'])
    expect(toggleSection(['terminal', 'updates'], 'terminal')).toEqual(['updates'])
  })
})

describe('parseCollapsed', () => {
  it('starts with every section open', () => {
    expect(parseCollapsed(null)).toEqual([])
  })

  it('keeps the sections it knows, in their order', () => {
    expect(parseCollapsed('["updates","gone","workspaces"]')).toEqual(['workspaces', 'updates'])
  })

  it('ignores what is not a list', () => {
    expect(parseCollapsed('{"terminal":true}')).toEqual([])
    expect(parseCollapsed('not json')).toEqual([])
  })
})
