import { useEffect, useRef, type MouseEvent } from 'react'
import { api } from '../../api'
import { Icon } from '../../components/Icon'
import { useRepository } from '../../stores/repository'
import { useUi } from '../../stores/ui'
import { activateTerminal, clearTerminal, closeTerminal, fitTerminal, openTerminal, showTerminal, useTerminals } from './terminalSessions'
import { NO_TABS } from './terminalTabs'

/** The terminals of a repository: a tab for each shell, and the active one below. */
export function Terminal({ cwd }: { cwd: string }) {
  const { tabs, active } = useTerminals((s) => s.byRepo[cwd]) ?? NO_TABS
  const host = useRef<HTMLDivElement>(null)
  const hide = () => useRepository.getState().patch({ bottom: null })

  // A repository with no terminal yet gets its first one when the panel opens.
  useEffect(() => {
    if ((useTerminals.getState().byRepo[cwd] ?? NO_TABS).tabs.length === 0) openTerminal(cwd, host.current!)
  }, [cwd])

  useEffect(() => {
    if (active) showTerminal(active, host.current!)
  }, [active, cwd])

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      const shown = useTerminals.getState().byRepo[cwd]?.active
      if (shown) fitTerminal(shown)
    })
    observer.observe(host.current!)
    return () => observer.disconnect()
  }, [cwd])

  // The last terminal is gone, closed here or ended in the shell: an empty panel has no use.
  const close = (key: string) => {
    closeTerminal(key)
    if ((useTerminals.getState().byRepo[cwd] ?? NO_TABS).tabs.length === 0) hide()
  }
  // The shells found on this computer, to start one that is not the default.
  const chooseShell = async (event: MouseEvent) => {
    // Read before the answer arrives: by then the event is no longer the current one.
    const { clientX: x, clientY: y } = event
    const profiles = await api.terminal.profiles()
    const items = profiles.map((profile) => ({ label: profile.isDefault ? `${profile.name} (default)` : profile.name, run: () => openTerminal(cwd, host.current!, profile.name) }))
    useUi.getState().showMenu({ x, y, items })
  }
  const hadTabs = useRef(false)
  useEffect(() => {
    if (tabs.length > 0) hadTabs.current = true
    else if (hadTabs.current) hide()
  }, [tabs.length])

  return (
    <div className="terminal-view">
      <div className="terminal-head">
        <div className="terminal-tabs" role="tablist" aria-label="Terminals">
          {tabs.map((tab) => (
            <div key={tab.key} role="tab" aria-selected={tab.key === active} className={`terminal-tab ${tab.key === active ? 'active' : ''}`} onClick={() => activateTerminal(tab.key)}>
              <Icon name="terminal" size={13} />
              <span className="terminal-title">{tab.title}</span>
              <button
                className="tab-close"
                aria-label={`Close ${tab.title}`}
                title="Close terminal"
                onClick={(event) => {
                  event.stopPropagation()
                  close(tab.key)
                }}
              >
                <Icon name="close" size={12} />
              </button>
            </div>
          ))}
          <button className="tab-add" aria-label="New terminal" title="New terminal" onClick={() => openTerminal(cwd, host.current!)}>
            <Icon name="plus" size={14} />
          </button>
          <button className="tab-add terminal-shells" aria-label="New terminal with another shell" title="New terminal with another shell" onClick={(event) => void chooseShell(event)}>
            <Icon name="chevron" size={12} />
          </button>
        </div>
        <button className="terminal-action" disabled={!active} onClick={() => active && clearTerminal(active)}>Clear</button>
        <button className="terminal-action" aria-label="Hide terminal panel" title="Hide panel (the terminals keep running)" onClick={hide}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="terminal-host" ref={host} />
    </div>
  )
}
