import { describe, expect, it } from 'vitest'
import { inlineTokens, isCurrentRelease, parseChangelog } from './changelog'

const sample = `# Changelog

Intro with a [link](https://example.com).

## Unreleased

### Added

- New thing.

## 0.0.4 - 2026-11-17

### Added

- **About Arbor**, with \`code\`.
- Second item.

### Fixed

- A fix.
`

describe('parseChangelog', () => {
  it('reads releases, dates, sections and items, and skips the introduction', () => {
    const releases = parseChangelog(sample)
    expect(releases.map((release) => [release.version, release.date])).toEqual([
      ['Unreleased', null],
      ['0.0.4', '2026-11-17']
    ])
    expect(releases[1].sections).toEqual([
      { title: 'Added', items: ['**About Arbor**, with `code`.', 'Second item.'] },
      { title: 'Fixed', items: ['A fix.'] }
    ])
  })

  it('reads the real changelog', async () => {
    const { readFile } = await import('node:fs/promises')
    const releases = parseChangelog(await readFile(new URL('../../../../../../CHANGELOG.md', import.meta.url), 'utf8'))
    expect(releases.length).toBeGreaterThanOrEqual(4)
    expect(releases.every((release) => release.sections.length > 0 && release.sections.every((section) => section.items.length > 0))).toBe(true)
  })
})

describe('isCurrentRelease', () => {
  it('matches a release by version and a develop build to Unreleased', () => {
    const [unreleased, release] = parseChangelog(sample)
    expect(isCurrentRelease(release, '0.0.4')).toBe(true)
    expect(isCurrentRelease(unreleased, '0.0.4')).toBe(false)
    expect(isCurrentRelease(unreleased, '0.0.5-develop.42')).toBe(true)
  })
})

describe('inlineTokens', () => {
  it('splits code, bold and links, keeping the rest as text', () => {
    expect(inlineTokens('Use `x` and **y**, see [docs](https://a.b/c).')).toEqual([
      { kind: 'text', text: 'Use ' },
      { kind: 'code', text: 'x' },
      { kind: 'text', text: ' and ' },
      { kind: 'strong', text: 'y' },
      { kind: 'text', text: ', see ' },
      { kind: 'link', text: 'docs', url: 'https://a.b/c' },
      { kind: 'text', text: '.' }
    ])
    expect(inlineTokens('plain')).toEqual([{ kind: 'text', text: 'plain' }])
  })
})
