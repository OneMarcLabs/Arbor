export const SECTIONS = ['workspaces', 'commits', 'terminal', 'graphs', 'updates'] as const
export type SectionId = (typeof SECTIONS)[number]

const KEY = 'arbor-settings-collapsed'

/** The collapsed sections after opening or closing one. */
export function toggleSection(collapsed: SectionId[], id: SectionId): SectionId[] {
  return collapsed.includes(id) ? collapsed.filter((item) => item !== id) : [...collapsed, id]
}

/** What was stored, without anything that is not a section of this version. */
export function parseCollapsed(stored: string | null): SectionId[] {
  try {
    const value: unknown = JSON.parse(stored ?? '[]')
    return Array.isArray(value) ? SECTIONS.filter((id) => value.includes(id)) : []
  } catch {
    return []
  }
}

// Every section starts open: with a handful of settings, closed sections would only add a click.
export function loadCollapsed(): SectionId[] {
  try {
    return parseCollapsed(localStorage.getItem(KEY))
  } catch {
    return []
  }
}

export function saveCollapsed(collapsed: SectionId[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(collapsed))
  } catch {
    // Without storage the sections simply open again next time.
  }
}
