import { useEffect, useRef } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal as XTerm } from '@xterm/xterm'
import { api } from '../../api'

// Follows the app theme: the colours come from the CSS tokens of the active theme.
function themeFromCss(): { background: string; foreground: string; cursor: string } {
  const style = getComputedStyle(document.documentElement)
  const token = (name: string) => style.getPropertyValue(name).trim()
  return { background: token('--terminal-bg'), foreground: token('--terminal-fg'), cursor: token('--terminal-fg') }
}

export function Terminal({ cwd }: { cwd: string }) {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const terminal = new XTerm({ fontSize: 12, fontFamily: 'monospace', cursorBlink: true, theme: themeFromCss() })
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
    void api.terminal.create(cwd).then((created) => {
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

  return <div className="terminal" ref={host} />
}
