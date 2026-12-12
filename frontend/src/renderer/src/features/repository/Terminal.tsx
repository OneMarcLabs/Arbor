import { useEffect, useRef } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal as XTerm, type ITheme } from '@xterm/xterm'
import { api } from '../../api'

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

export function Terminal({ cwd }: { cwd: string }) {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const terminal = new XTerm({ fontSize: 13, fontFamily: FONT_FAMILY, cursorBlink: true, theme: themeFromCss() })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(host.current!)
    fit.fit()

    let id: number | null = null
    let disposed = false
    // The shell can print its prompt before the answer with the terminal's id arrives. That
    // output is kept until the id is known, or the terminal would open blank.
    let early: [number, string][] | null = []
    const show = (data: string) => {
      terminal.write(data)
      // The shell has answered: from here on, what is typed reaches a prompt.
      if (host.current) host.current.dataset.ready = ''
    }
    const removeListener = api.terminal.onData((source, data) => {
      if (early) early.push([source, data])
      else if (source === id) show(data)
    })
    const input = terminal.onData((data) => {
      if (id !== null) api.terminal.input(id, data)
    })
    // The shell starts at the size of the panel, so a prompt that fills the line is drawn once and right.
    void api.terminal.create(cwd, terminal.cols, terminal.rows).then((created) => {
      if (disposed) return api.terminal.kill(created)
      id = created
      for (const [source, data] of early ?? []) if (source === created) show(data)
      early = null
      api.terminal.resize(created, terminal.cols, terminal.rows)
    })

    const observer = new ResizeObserver(() => {
      fit.fit()
      if (id !== null) api.terminal.resize(id, terminal.cols, terminal.rows)
    })
    observer.observe(host.current!)
    const themeObserver = new MutationObserver(() => {
      terminal.options.theme = themeFromCss()
    })
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    return () => {
      disposed = true
      observer.disconnect()
      themeObserver.disconnect()
      input.dispose()
      removeListener()
      if (id !== null) api.terminal.kill(id)
      terminal.dispose()
    }
  }, [cwd])

  // Not "terminal": xterm gives that class to its own element, which would take these styles too.
  return <div className="terminal-panel" ref={host} />
}
