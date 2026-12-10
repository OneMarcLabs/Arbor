import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { Icon } from './components/Icon'
import { DialogHost, MenuHost, ToastHost } from './components/Overlays'
import { AboutDialog } from './features/shell/AboutDialog'
import { ChangelogDialog } from './features/shell/ChangelogDialog'
import { AccountsView } from './features/accounts/AccountsView'
import { CommandPalette, type Page } from './features/palette/CommandPalette'
import { baseName } from './features/repository/format'
import { RepositoryView } from './features/repository/RepositoryView'
import { SettingsView } from './features/settings/SettingsView'
import { StatusBar } from './features/shell/StatusBar'
import { BatchDialog } from './features/workspaces/BatchDialog'
import { WorkspacesView } from './features/workspaces/WorkspacesView'
import { useRepository } from './stores/repository'
import { useUi } from './stores/ui'
import { useWorkspaces } from './stores/workspaces'

const DOUBLE_SHIFT_MS = 350

type Theme = 'dark' | 'light'

function storedTheme(): Theme {
  try {
    return localStorage.getItem('arbor-theme') === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

/** The terminal keeps its own shortcuts while it has focus. */
const terminalHasFocus = () => document.activeElement?.closest('.xterm') != null

export function App() {
  const repo = useRepository((s) => s.repo)
  const tabs = useRepository((s) => s.tabs)
  const { open, activate, closeTab, refresh, restore } = useRepository.getState()
  const showError = useUi((s) => s.showError)
  const showsBatch = useWorkspaces((s) => s.batch !== null && !s.batch.hidden)
  const [page, setPage] = useState<Page>('workspaces')
  const [theme, setTheme] = useState<Theme>(storedTheme)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [changelogOpen, setChangelogOpen] = useState(false)
  const lastShift = useRef(0)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('arbor-theme', theme)
    } catch {
      // The theme simply will not persist.
    }
  }, [theme])

  useEffect(() => {
    const onFocus = () => {
      void refresh()
      void useWorkspaces.getState().refreshOverviews()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])

  useEffect(() => api.onBackendExit(showError), [showError])

  useEffect(() => {
    void useWorkspaces.getState().load()
    void restore(new URLSearchParams(window.location.search).get('repo'))
  }, [restore])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (terminalHasFocus()) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((isOpen) => !isOpen)
      } else if (event.key === 'Shift' && !event.repeat) {
        const now = performance.now()
        if (now - lastShift.current < DOUBLE_SHIFT_MS) {
          setPaletteOpen(true)
          lastShift.current = 0
        } else {
          lastShift.current = now
        }
      } else {
        lastShift.current = 0
      }
    }
    // A click between two Shift presses is Shift+click range selection, not a double Shift.
    const onMouseDown = () => {
      lastShift.current = 0
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('mousedown', onMouseDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('mousedown', onMouseDown, true)
    }
  }, [])

  const openFolder = async () => {
    const path = await api.pickFolder()
    if (path) await open(path)
  }

  const goTo = useCallback(
    (target: Page) => {
      setPage(target)
      void activate(null)
    },
    [activate]
  )

  const openAbout = useCallback(() => setAboutOpen(true), [])
  const closeAbout = useCallback(() => setAboutOpen(false), [])
  const openChangelog = useCallback(() => {
    setAboutOpen(false)
    setChangelogOpen(true)
  }, [])
  const closeChangelog = useCallback(() => setChangelogOpen(false), [])

  const toggleTheme = useCallback(() => setTheme((current) => (current === 'dark' ? 'light' : 'dark')), [])

  return (
    <div className="app">
      <nav className="tabs">
        <span className="brand">Arbor</span>
        <button className={`tab ${!repo && page === 'workspaces' ? 'active' : ''}`} onClick={() => goTo('workspaces')}>
          <Icon name="home" /> Workspaces
        </button>
        {tabs.map((tab) => (
          <div
            key={tab}
            className={`tab ${tab === repo ? 'active' : ''}`}
            title={tab}
            onClick={() => void activate(tab)}
            // The middle button closes a tab, as in browsers and editors. Preventing the
            // mousedown stops Linux primary-selection paste and Windows autoscroll.
            onMouseDown={(event) => event.button === 1 && event.preventDefault()}
            onAuxClick={(event) => {
              if (event.button !== 1) return
              event.preventDefault()
              void closeTab(tab)
            }}
          >
            {baseName(tab)}
            <button
              className="tab-close"
              aria-label={`Close ${baseName(tab)}`}
              onClick={(event) => {
                event.stopPropagation()
                void closeTab(tab)
              }}
            >
              <Icon name="close" size={12} />
            </button>
          </div>
        ))}
        <button className="tab-add" title="Open repository" aria-label="Open repository" onClick={() => void openFolder()}>
          <Icon name="plus" />
        </button>
        <div className="spacer" />
        <button className={`tab ${!repo && page === 'accounts' ? 'active' : ''}`} onClick={() => goTo('accounts')}>
          <Icon name="key" /> Accounts
        </button>
        <button className={`tab ${!repo && page === 'settings' ? 'active' : ''}`} onClick={() => goTo('settings')}>
          <Icon name="settings" /> Settings
        </button>
        <button className="tab-add" title="Toggle theme" aria-label="Toggle theme" onClick={toggleTheme}>
          <Icon name="sun" />
        </button>
        <button className="tab-add" title="About Arbor" aria-label="About Arbor" onClick={() => setAboutOpen(true)}>
          <Icon name="help" />
        </button>
      </nav>
      <div className="app-body">
        <div className="app-main">{repo ? <RepositoryView key={repo} /> : page === 'workspaces' ? <WorkspacesView /> : page === 'accounts' ? <AccountsView /> : <SettingsView />}</div>
      </div>
      <StatusBar onOpenPalette={() => setPaletteOpen(true)} onOpenChangelog={openChangelog} />
      {showsBatch && <BatchDialog />}
      <ToastHost />
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} navigate={goTo} toggleTheme={toggleTheme} openAbout={openAbout} openChangelog={openChangelog} />}
      {aboutOpen && <AboutDialog onClose={closeAbout} onOpenChangelog={openChangelog} />}
      {changelogOpen && <ChangelogDialog onClose={closeChangelog} />}
      <DialogHost />
      <MenuHost />
    </div>
  )
}
