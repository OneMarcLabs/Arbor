import { describe, expect, it } from 'vitest'
import { addTab, NO_TABS, removeTab, shellName, uniqueTitle, type TerminalTabs } from './terminalTabs'

const three: TerminalTabs = { tabs: [{ key: 'a', title: 'zsh' }, { key: 'b', title: 'zsh 2' }, { key: 'c', title: 'bash' }], active: 'b' }

describe('shellName', () => {
  it('keeps the file name of the shell', () => {
    expect(shellName('/usr/bin/zsh')).toBe('zsh')
    expect(shellName('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe')).toBe('powershell')
    expect(shellName('pwsh.exe')).toBe('pwsh')
    expect(shellName('bash')).toBe('bash')
  })
})

describe('uniqueTitle', () => {
  it('numbers a shell that is already open, reusing a number that was closed', () => {
    expect(uniqueTitle([], 'zsh')).toBe('zsh')
    expect(uniqueTitle(['zsh'], 'zsh')).toBe('zsh 2')
    expect(uniqueTitle(['zsh', 'zsh 3'], 'zsh')).toBe('zsh 2')
    expect(uniqueTitle(['zsh', 'zsh 2'], 'bash')).toBe('bash')
  })
})

describe('addTab', () => {
  it('puts the new tab last and makes it active', () => {
    expect(addTab(NO_TABS, { key: 'a', title: 'zsh' })).toEqual({ tabs: [{ key: 'a', title: 'zsh' }], active: 'a' })
    expect(addTab(three, { key: 'd', title: 'zsh 3' }).active).toBe('d')
  })
})

describe('removeTab', () => {
  it('moves to the tab that takes the place of the active one', () => {
    expect(removeTab(three, 'b')).toEqual({ tabs: [three.tabs[0], three.tabs[2]], active: 'c' })
  })

  it('moves to the last tab when the active one was last', () => {
    expect(removeTab({ ...three, active: 'c' }, 'c').active).toBe('b')
  })

  it('keeps the active tab when another one closes', () => {
    expect(removeTab(three, 'a').active).toBe('b')
  })

  it('has no active tab when the only one closes, and ignores an unknown tab', () => {
    expect(removeTab({ tabs: [{ key: 'a', title: 'zsh' }], active: 'a' }, 'a')).toEqual(NO_TABS)
    expect(removeTab(three, 'x')).toBe(three)
  })
})
