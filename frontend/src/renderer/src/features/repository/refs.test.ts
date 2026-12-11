import { describe, expect, it } from 'vitest'
import { refLabel, splitRefs } from './refs'

describe('refLabel', () => {
  it('drops the HEAD arrow and the tag prefix', () => {
    expect(refLabel('HEAD -> feat/x')).toBe('feat/x')
    expect(refLabel('tag: v1.0')).toBe('v1.0')
    expect(refLabel('origin/main')).toBe('origin/main')
    expect(refLabel('HEAD')).toBe('HEAD')
  })

  it('only strips the prefixes at the start', () => {
    expect(refLabel('feat/tag: odd')).toBe('feat/tag: odd')
  })
})

describe('splitRefs', () => {
  it('shows the first ref and counts the others', () => {
    expect(splitRefs(['HEAD -> main', 'origin/main', 'tag: v1.0'])).toEqual({ shown: 'HEAD -> main', hidden: ['origin/main', 'tag: v1.0'] })
  })

  it('has nothing hidden with a single ref, and nothing at all without refs', () => {
    expect(splitRefs(['origin/main'])).toEqual({ shown: 'origin/main', hidden: [] })
    expect(splitRefs([])).toEqual({ shown: null, hidden: [] })
  })
})
