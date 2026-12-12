export interface TerminalTab {
  key: string
  title: string
}

/** The terminals of one repository, in the order of their tabs. */
export interface TerminalTabs {
  tabs: TerminalTab[]
  active: string | null
}

export const NO_TABS: TerminalTabs = { tabs: [], active: null }

/** What a tab shows for a shell: its file name, without the folder or a Windows extension. */
export function shellName(shell: string): string {
  const file = shell.split(/[\\/]/).pop() ?? shell
  return file.replace(/\.(exe|cmd|bat)$/i, '') || shell
}

/** A title no other tab has: the second zsh is "zsh 2", and a closed number is used again. */
export function uniqueTitle(taken: string[], name: string): string {
  if (!taken.includes(name)) return name
  let number = 2
  while (taken.includes(`${name} ${number}`)) number++
  return `${name} ${number}`
}

/** A new tab goes last and becomes the active one. */
export function addTab(state: TerminalTabs, tab: TerminalTab): TerminalTabs {
  return { tabs: [...state.tabs, tab], active: tab.key }
}

/** Closing the active tab moves to the one that takes its place, or to the last one left. */
export function removeTab(state: TerminalTabs, key: string): TerminalTabs {
  const index = state.tabs.findIndex((tab) => tab.key === key)
  if (index < 0) return state
  const tabs = state.tabs.filter((tab) => tab.key !== key)
  const active = state.active === key ? (tabs[index] ?? tabs[tabs.length - 1])?.key ?? null : state.active
  return { tabs, active }
}
