// Reads CHANGELOG.md, which follows Keep a Changelog: "## <version> - <date>" releases (or
// "## Unreleased"), "### Added/Changed/Fixed" sections and "- " items, one line per item.

export interface ChangelogSection {
  title: string
  items: string[]
}

export interface ChangelogRelease {
  version: string
  date: string | null
  sections: ChangelogSection[]
}

export function parseChangelog(text: string): ChangelogRelease[] {
  const releases: ChangelogRelease[] = []
  let release: ChangelogRelease | null = null
  let section: ChangelogSection | null = null

  for (const line of text.split(/\r?\n/)) {
    const heading = /^## (.+?)(?: - (\d{4}-\d{2}-\d{2}))?\s*$/.exec(line)
    if (heading) {
      release = { version: heading[1].trim(), date: heading[2] ?? null, sections: [] }
      releases.push(release)
      section = null
      continue
    }
    const sub = /^### (.+?)\s*$/.exec(line)
    if (sub && release) {
      section = { title: sub[1], items: [] }
      release.sections.push(section)
      continue
    }
    const item = /^- (.+)$/.exec(line)
    if (item && section) section.items.push(item[1])
  }
  return releases
}

/** Whether a changelog heading is the release of the running version; develop builds match "Unreleased". */
export function isCurrentRelease(release: ChangelogRelease, appVersion: string): boolean {
  if (appVersion.includes('-')) return release.version === 'Unreleased'
  return release.version === appVersion
}

export type InlineToken = { kind: 'text' | 'code' | 'strong'; text: string } | { kind: 'link'; text: string; url: string }

/** Splits an item into text, `code`, **bold** and [links](url). Anything else stays plain text. */
export function inlineTokens(text: string): InlineToken[] {
  const tokens: InlineToken[] = []
  const pattern = /`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) tokens.push({ kind: 'text', text: text.slice(last, match.index) })
    if (match[1] !== undefined) tokens.push({ kind: 'code', text: match[1] })
    else if (match[2] !== undefined) tokens.push({ kind: 'strong', text: match[2] })
    else tokens.push({ kind: 'link', text: match[3], url: match[4] })
    last = match.index + match[0].length
  }
  if (last < text.length) tokens.push({ kind: 'text', text: text.slice(last) })
  return tokens
}
