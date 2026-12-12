import { FitAddon } from '@xterm/addon-fit'
import { Terminal as XTerm, type ITheme } from '@xterm/xterm'
import { create } from 'zustand'
import { api, errorMessage, rpc } from '../../api'
import { addTab, NO_TABS, removeTab, shellName, uniqueTitle, type TerminalTabs } from './terminalTabs'

/**
 * Prompts such as powerlevel10k draw their icons and separators with glyphs that only patched
 * fonts have. The common ones come first, so a prompt looks as it does in the user's own
 * terminal when one is installed, and the system monospace font is the fallback.
 */
const FONT_FAMILY = [
  'MesloLGS NF',
  'MesloLGS Nerd Font Mono',
  'FiraCode Nerd Font Mono',
  'JetBrainsMono Nerd Font Mono',
  'JetBrainsMono NF',
  'Hack Nerd Font Mono',
  'CaskaydiaMono Nerd Font Mono',
  'CaskaydiaCove Nerd Font Mono',
  'SauceCodePro Nerd Font Mono',
  'UbuntuMono Nerd Font Mono',
  'DejaVuSansM Nerd Font Mono',
  'Symbols Nerd Font Mono',
]
  .map((name) => `"${name}"`)
  .concat('monospace')
  .join(', ')

/** The font from the settings comes first; the usual ones still fill in the glyphs it lacks. */
export function terminalFontFamily(chosen: string | null | undefined): string {
  return chosen?.trim() ? `${chosen.trim()}, ${FONT_FAMILY}` : FONT_FAMILY
}

interface TerminalSettings {
  terminalShell: string | null
  terminalFont: string | null
}

// Read again for each new terminal, so a change in the settings needs no restart.
const terminalSettings = (): Promise<TerminalSettings> => rpc<TerminalSettings>('GetSettings').catch(() => ({ terminalShell: null, terminalFont: null }))

// The sixteen ANSI colours, chosen to stay readable on the background of each theme.
const PALETTES: Record<'dark' | 'light', ITheme> = {
  dark: {
    black: '#3b3b3b', red: '#f14c4c', green: '#23d18b', yellow: '#e5e510', blue: '#3b8eea', magenta: '#d670d6', cyan: '#29b8db', white: '#cccccc',
    brightBlack: '#808080', brightRed: '#f47171', brightGreen: '#4be0a4', brightYellow: '#f5f543', brightBlue: '#6cb0f5', brightMagenta: '#e394e3', brightCyan: '#5fd0ea', brightWhite: '#ffffff',
    selectionBackground: '#264f78',
  },
  light: {
    black: '#1f1f1f', red: '#c72e2e', green: '#0f7b3f', yellow: '#8a6a00', blue: '#0451a5', magenta: '#a626a4', cyan: '#0f7184', white: '#6e6e6e',
    brightBlack: '#5c5c5c', brightRed: '#d9412f', brightGreen: '#148f4d', brightYellow: '#9a7700', brightBlue: '#0b63c5', brightMagenta: '#bc05bc', brightCyan: '#0598bc', brightWhite: '#3b3b3b',
    selectionBackground: '#add6ff',
  },
}

// Follows the app theme: background and text come from the CSS tokens of the active theme.
function themeFromCss(): ITheme {
  const style = getComputedStyle(document.documentElement)
  const token = (name: string) => style.getPropertyValue(name).trim()
  const palette = PALETTES[document.documentElement.dataset.theme === 'light' ? 'light' : 'dark']
  return { ...palette, background: token('--terminal-bg'), foreground: token('--terminal-fg'), cursor: token('--terminal-fg') }
}

/**
 * A terminal outlives the panel that shows it: hiding the panel or moving to another repository
 * keeps the shell and what it printed. So the xterm instance and its element live here, outside
 * React, and the panel only places the element of the active one.
 */
interface Session {
  key: string
  repo: string
  element: HTMLDivElement
  xterm: XTerm
  fit: FitAddon
  /** The id of the shell in the main process, once it has answered. */
  pty: number | null
  closed: boolean
}

const sessions = new Map<string, Session>()
const byPty = new Map<number, Session>()
// The shell can print its prompt before the answer with its id arrives. That output is kept
// until the id is known, or the terminal would open blank.
let early: [number, string][] = []
let nextKey = 1
let listening = false

/** The tabs of each repository, which is what the panel draws. */
export const useTerminals = create<{ byRepo: Record<string, TerminalTabs> }>(() => ({ byRepo: {} }))

const tabsOf = (repo: string): TerminalTabs => useTerminals.getState().byRepo[repo] ?? NO_TABS
const setTabs = (repo: string, tabs: TerminalTabs) => useTerminals.setState({ byRepo: { ...useTerminals.getState().byRepo, [repo]: tabs } })

function show(session: Session, data: string): void {
  session.xterm.write(data)
  // The shell has answered: from here on, what is typed reaches a prompt.
  session.element.dataset.ready = ''
}

function listen(): void {
  if (listening) return
  listening = true
  api.terminal.onData((pty, data) => {
    const session = byPty.get(pty)
    if (session) show(session, data)
    else if (early.length < 500) early.push([pty, data])
  })
  api.terminal.onExit((pty) => {
    const session = byPty.get(pty)
    if (session) closeTerminal(session.key)
  })
  new MutationObserver(() => {
    for (const session of sessions.values()) session.xterm.options.theme = themeFromCss()
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
}

function place(session: Session, host: HTMLElement): void {
  if (session.element.parentElement !== host) host.replaceChildren(session.element)
}

/** Starts a shell in the repository and shows it in the panel: the one asked for, or the one of the settings. */
export function openTerminal(repo: string, host: HTMLElement, shell?: string): void {
  listen()
  const element = document.createElement('div')
  element.className = 'terminal-panel'
  const xterm = new XTerm({ fontSize: 13, fontFamily: FONT_FAMILY, cursorBlink: true, theme: themeFromCss() })
  const fit = new FitAddon()
  xterm.loadAddon(fit)
  const session: Session = { key: `t${nextKey++}`, repo, element, xterm, fit, pty: null, closed: false }
  sessions.set(session.key, session)
  // xterm measures its font when it opens, so the element is in the page first.
  place(session, host)
  xterm.open(element)
  fit.fit()
  xterm.onData((data) => {
    if (session.pty !== null) api.terminal.input(session.pty, data)
  })
  // Named after the shell once it is known; the tab is there from the first moment.
  setTabs(repo, addTab(tabsOf(repo), { key: session.key, title: 'Terminal' }))
  void terminalSettings()
    .then((settings) => {
      if (session.closed) return null
      if (settings.terminalFont) {
        xterm.options.fontFamily = terminalFontFamily(settings.terminalFont)
        fit.fit()
      }
      // The shell starts at the size of the panel, so a prompt that fills the line is drawn once and right.
      return api.terminal.create(repo, xterm.cols, xterm.rows, shell ?? settings.terminalShell)
    })
    .then((created) => {
      if (!created) return
      const { id, shell: name } = created
      if (session.closed) return api.terminal.kill(id)
      session.pty = id
      byPty.set(id, session)
      for (const [pty, data] of early) if (pty === id) show(session, data)
      early = early.filter(([pty]) => pty !== id)
      const current = tabsOf(repo)
      const title = uniqueTitle(current.tabs.filter((tab) => tab.key !== session.key).map((tab) => tab.title), shellName(name))
      setTabs(repo, { ...current, tabs: current.tabs.map((tab) => (tab.key === session.key ? { ...tab, title } : tab)) })
      api.terminal.resize(id, xterm.cols, xterm.rows)
    })
    .catch((error) => {
      // The tab stays, with the reason, instead of vanishing: the shell of the settings may not exist here.
      if (!session.closed) show(session, `\x1b[31m${errorMessage(error)}\x1b[0m\r\nChoose another shell in Settings, or open one from the menu beside the + button.\r\n`)
    })
  xterm.focus()
}

/** Makes a terminal the visible one of its repository. */
export function activateTerminal(key: string): void {
  const session = sessions.get(key)
  if (session) setTabs(session.repo, { ...tabsOf(session.repo), active: key })
}

/** Puts a terminal in the panel, at the size the panel has now. */
export function showTerminal(key: string, host: HTMLElement): void {
  const session = sessions.get(key)
  if (!session) return
  place(session, host)
  fitTerminal(key)
  session.xterm.refresh(0, session.xterm.rows - 1)
  session.xterm.focus()
}

export function fitTerminal(key: string): void {
  const session = sessions.get(key)
  if (!session || !session.element.isConnected || session.element.clientHeight === 0) return
  session.fit.fit()
  if (session.pty !== null) api.terminal.resize(session.pty, session.xterm.cols, session.xterm.rows)
}

/** Gives every open terminal the font of the settings, right after they are saved. */
export function applyTerminalFont(chosen: string | null): void {
  for (const session of sessions.values()) {
    session.xterm.options.fontFamily = terminalFontFamily(chosen)
    fitTerminal(session.key)
  }
}

/** Empties the screen and the scrollback; the shell goes on. */
export function clearTerminal(key: string): void {
  const session = sessions.get(key)
  session?.xterm.clear()
  session?.xterm.focus()
}

/** Ends the shell and removes its tab. */
export function closeTerminal(key: string): void {
  const session = sessions.get(key)
  if (!session) return
  session.closed = true
  sessions.delete(key)
  if (session.pty !== null) {
    byPty.delete(session.pty)
    api.terminal.kill(session.pty)
  }
  session.xterm.dispose()
  session.element.remove()
  setTabs(session.repo, removeTab(tabsOf(session.repo), key))
}

/** A repository that closes takes its shells with it. */
export function closeTerminalsOf(repo: string): void {
  for (const tab of tabsOf(repo).tabs) closeTerminal(tab.key)
}
