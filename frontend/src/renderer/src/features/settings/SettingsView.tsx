import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, errorMessage, rpc } from '../../api'
import { Icon } from '../../components/Icon'
import { applyTerminalFont } from '../repository/terminalSessions'
import { feedUrlProblem } from './feed'
import { loadCollapsed, saveCollapsed, toggleSection, type SectionId } from './sections'

interface Settings {
  batchConcurrency: number
  minBatchConcurrency: number
  maxBatchConcurrency: number
  updateFeedUrl: string | null
  offerMergeRequest: boolean
  updateChannel: string | null
  terminalShell: string | null
  terminalFont: string | null
  graphifyPath: string | null
  graphifyParallel: number
  graphifyLocalOnly: boolean
  graphifyOnImport: boolean
  graphifyAutoRebuild: boolean
  maxGraphifyParallel: number
}

/** What the tool that builds code graphs answered when asked for its version. */
interface GraphTool {
  found: boolean
  command: string
  version: string | null
  problem: string | null
}

/** What a section sends: only its own fields; the rest keeps the values last saved. */
type Stored = Pick<Settings, 'batchConcurrency' | 'updateFeedUrl' | 'offerMergeRequest' | 'updateChannel' | 'terminalShell' | 'terminalFont' | 'graphifyPath' | 'graphifyParallel' | 'graphifyLocalOnly' | 'graphifyOnImport' | 'graphifyAutoRebuild'>

type UpdateInfo = Awaited<ReturnType<typeof api.updateInfo>>

// The value of the shell list that stands for a command line typed by the user.
const CUSTOM_SHELL = '__command__'

interface SectionProps {
  id: SectionId
  title: string
  summary: string
  open: boolean
  onToggle: (id: SectionId) => void
  /** Why the section cannot be saved as it is, or null. */
  problem: string | null
  /** What went wrong the last time it was saved, or null. */
  failure: string | null
  saved: boolean
  onSave: () => void
  extra?: ReactNode
  children: ReactNode
}

/** A group of settings that opens and closes, and saves on its own. */
function Section({ id, title, summary, open, onToggle, problem, failure, saved, onSave, extra, children }: SectionProps) {
  return (
    <section className={`settings-section ${open ? 'open' : ''}`} aria-label={title}>
      <button className="settings-section-head" aria-expanded={open} aria-controls={`settings-${id}`} onClick={() => onToggle(id)}>
        <Icon name="chevron" size={14} />
        <span className="settings-section-title">
          <strong>{title}</strong>
          <small>{summary}</small>
        </span>
      </button>
      {open && (
        <div className="settings-section-body" id={`settings-${id}`}>
          {children}
          <div className="setting-actions">
            <button className="primary" disabled={problem !== null} onClick={onSave}>Save</button>
            {extra}
            {saved && <span className="muted">Saved</span>}
            {problem && <span className="danger-text">{problem}</span>}
            {failure && <span className="danger-text" role="alert">{failure}</span>}
          </div>
        </div>
      )}
    </section>
  )
}

export function SettingsView() {
  // The values as they are stored, which a section keeps for the fields that are not its own.
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [feed, setFeed] = useState('')
  const [offer, setOffer] = useState(true)
  // null follows the channel of the installed build.
  const [channel, setChannel] = useState<string | null>(null)
  // null starts the default shell of the system.
  const [shell, setShell] = useState<string | null>(null)
  const [customShell, setCustomShell] = useState(false)
  const [font, setFont] = useState('')
  const [graphPath, setGraphPath] = useState('')
  const [graphParallel, setGraphParallel] = useState('')
  const [graphLocal, setGraphLocal] = useState(true)
  const [graphOnImport, setGraphOnImport] = useState(false)
  const [graphAuto, setGraphAuto] = useState(false)
  const [graphTool, setGraphTool] = useState<GraphTool | null>(null)
  // Only the answer to the latest question counts: the first look can come back after a save has asked again.
  const toolAsked = useRef(0)
  const detectGraphTool = async () => {
    const asked = ++toolAsked.current
    const found = await rpc<GraphTool>('GetGraphTool').catch(() => null)
    if (asked === toolAsked.current) setGraphTool(found)
  }
  const [shells, setShells] = useState<{ name: string; isDefault: boolean }[]>([])
  const [updates, setUpdates] = useState<UpdateInfo | null>(null)
  const [collapsed, setCollapsed] = useState<SectionId[]>(loadCollapsed)
  const [saved, setSaved] = useState<SectionId | null>(null)
  const [failure, setFailure] = useState<{ section: SectionId; message: string } | null>(null)

  useEffect(() => {
    rpc<Settings>('GetSettings').then(
      (loaded) => {
        setSettings(loaded)
        setValue(String(loaded.batchConcurrency))
        setFeed(loaded.updateFeedUrl ?? '')
        setOffer(loaded.offerMergeRequest)
        setChannel(loaded.updateChannel)
        setFont(loaded.terminalFont ?? '')
        setGraphPath(loaded.graphifyPath ?? '')
        setGraphParallel(String(loaded.graphifyParallel))
        setGraphLocal(loaded.graphifyLocalOnly)
        setGraphOnImport(loaded.graphifyOnImport)
        setGraphAuto(loaded.graphifyAutoRebuild)
        // A saved shell that is not one of the shells found here is a command line.
        void api.terminal.profiles().then((found) => {
          setShells(found)
          setShell(loaded.terminalShell)
          setCustomShell(loaded.terminalShell !== null && !found.some((profile) => profile.name === loaded.terminalShell))
        })
      },
      (error) => setLoadError(errorMessage(error))
    )
    void api.updateInfo().then(setUpdates)
    void detectGraphTool()
  }, [])

  if (!settings) return loadError ? <div className="accounts settings"><p className="danger-text settings-load-error" role="alert">{loadError}</p></div> : null

  const parsed = Number(value)
  const concurrencyValid = value !== '' && Number.isInteger(parsed) && parsed >= settings.minBatchConcurrency && parsed <= settings.maxBatchConcurrency
  const buildChannel = updates?.channel ?? 'latest'
  const shownChannel = channel ?? buildChannel
  const defaultShellName = shells.find((profile) => profile.isDefault)?.name

  const edited = () => {
    setSaved(null)
    setFailure(null)
  }
  const toggle = (id: SectionId) => {
    const next = toggleSection(collapsed, id)
    setCollapsed(next)
    saveCollapsed(next)
  }

  // Saves the fields of one section on top of what is stored, so an unfinished edit elsewhere is not saved with it.
  const save = async (section: SectionId, changes: Partial<Stored>, after?: () => void | Promise<void>) => {
    const { batchConcurrency, updateFeedUrl, offerMergeRequest, updateChannel, terminalShell, terminalFont, graphifyPath, graphifyParallel, graphifyLocalOnly, graphifyOnImport, graphifyAutoRebuild } = settings
    const next: Stored = { batchConcurrency, updateFeedUrl, offerMergeRequest, updateChannel, terminalShell, terminalFont, graphifyPath, graphifyParallel, graphifyLocalOnly, graphifyOnImport, graphifyAutoRebuild, ...changes }
    try {
      setFailure(null)
      await rpc('UpdateSettings', next)
      setSettings({ ...settings, ...next })
      await after?.()
      setSaved(section)
    } catch (error) {
      setSaved(null)
      setFailure({ section, message: errorMessage(error) })
    }
  }

  const saveUpdates = () => {
    const trimmed = feed.trim()
    const customFeed = trimmed ? (trimmed.endsWith('/') ? trimmed : `${trimmed}/`) : null
    return save('updates', { updateFeedUrl: customFeed, updateChannel: channel }, async () => {
      // Applies the feed and the channel now, so the next check does not wait for a restart.
      await api.applyUpdateFeed(customFeed, channel)
      setFeed(customFeed ?? '')
    })
  }

  const saveTerminal = () => {
    const terminalShell = shell?.trim() || null
    const terminalFont = font.trim() || null
    // Open terminals take the font now; the shell is for the terminals opened from here on.
    return save('terminal', { terminalShell, terminalFont }, () => applyTerminalFont(terminalFont))
  }

  const parallel = Number(graphParallel)
  const parallelValid = graphParallel !== '' && Number.isInteger(parallel) && parallel >= 1 && parallel <= settings.maxGraphifyParallel
  // Saving asks the tool again, so the section says at once whether the new command answers.
  const saveGraphs = () =>
    save('graphs', { graphifyPath: graphPath.trim() || null, graphifyParallel: parallel, graphifyLocalOnly: graphLocal, graphifyOnImport: graphOnImport, graphifyAutoRebuild: graphAuto }, detectGraphTool)

  const section = (id: SectionId) => ({
    id,
    open: !collapsed.includes(id),
    onToggle: toggle,
    saved: saved === id,
    failure: failure?.section === id ? failure.message : null,
  })

  return (
    <div className="accounts settings">
      <div className="toolbar">
        <h2>Settings</h2>
      </div>
      <div className="account-list settings-sections">
        <Section
          {...section('workspaces')}
          title="Workspaces"
          summary="How many repositories a batch action works on at the same time."
          problem={concurrencyValid ? null : `Enter a whole number from ${settings.minBatchConcurrency} to ${settings.maxBatchConcurrency}.`}
          onSave={() => void save('workspaces', { batchConcurrency: parsed })}
        >
          <label className="setting">
            <strong>Repositories processed in parallel</strong>
            <small>Used by batch actions. Default 6, maximum {settings.maxBatchConcurrency}. Higher values put more load on the Git server.</small>
            <input
              type="number"
              min={settings.minBatchConcurrency}
              max={settings.maxBatchConcurrency}
              value={value}
              onChange={(event) => {
                setValue(event.target.value)
                edited()
              }}
            />
          </label>
        </Section>

        <Section
          {...section('commits')}
          title="Commits"
          summary="What Arbor offers after a commit."
          problem={null}
          onSave={() => void save('commits', { offerMergeRequest: offer })}
        >
          <label className="setting setting-check">
            <input
              type="checkbox"
              checked={offer}
              onChange={(event) => {
                setOffer(event.target.checked)
                edited()
              }}
            />
            <span>
              <strong>Offer to push and open a merge request after a commit</strong>
              <small>On work branches (not main, master, develop and the like), the message after a commit has Push and Push and open merge request buttons.</small>
            </span>
          </label>
        </Section>

        <Section
          {...section('terminal')}
          title="Terminal"
          summary="The shell a new terminal starts, and the font it is drawn with."
          problem={null}
          onSave={() => void saveTerminal()}
        >
          <label className="setting">
            <strong>Terminal shell</strong>
            <small>
              The shell a new terminal starts. The list has the shells found on this computer; a command is a program and its arguments, with quotes around a path that has spaces. Terminals already open keep their shell.
            </small>
            <select
              aria-label="Terminal shell"
              value={customShell ? CUSTOM_SHELL : (shell ?? '')}
              onChange={(event) => {
                setCustomShell(event.target.value === CUSTOM_SHELL)
                setShell(event.target.value === CUSTOM_SHELL ? '' : event.target.value || null)
                edited()
              }}
            >
              <option value="">System default{defaultShellName ? ` (${defaultShellName})` : ''}</option>
              {shells.map((profile) => (
                <option key={profile.name} value={profile.name}>{profile.name}</option>
              ))}
              <option value={CUSTOM_SHELL}>Command…</option>
            </select>
            {customShell && (
              <input
                className="setting-wide"
                aria-label="Terminal shell command"
                placeholder={api.platform === 'win32' ? '"C:\\Program Files\\Git\\bin\\bash.exe" --login -i' : '/usr/bin/fish --login'}
                value={shell ?? ''}
                spellCheck={false}
                onChange={(event) => {
                  setShell(event.target.value)
                  edited()
                }}
              />
            )}
          </label>
          <label className="setting">
            <strong>Terminal font</strong>
            <small>
              A font name, or several separated by commas. Leave empty to use the first patched (Nerd) font found, which is what prompts with icons need, and the system monospace font otherwise.
            </small>
            <input
              className="setting-wide"
              aria-label="Terminal font"
              placeholder="FiraCode Nerd Font Mono"
              value={font}
              spellCheck={false}
              onChange={(event) => {
                setFont(event.target.value)
                edited()
              }}
            />
          </label>
        </Section>

        <Section
          {...section('graphs')}
          title="Code graphs"
          summary="Graphs of the code of each repository, built by graphify, a separate tool that you install."
          problem={parallelValid ? null : `Enter a whole number from 1 to ${settings.maxGraphifyParallel}.`}
          onSave={() => void saveGraphs()}
        >
          <div className={`setting graph-tool ${graphTool?.found ? 'found' : ''}`} role="status">
            <strong>{graphTool === null ? 'Looking for graphify…' : graphTool.found ? `graphify ${graphTool.version} is installed` : 'graphify was not found'}</strong>
            {graphTool && !graphTool.found && (
              <small>
                {graphTool.problem} Arbor does not include graphify. It is a Python tool under the Apache-2.0 licence: install it with <code>pipx install graphifyy</code> (or <code>pip install graphifyy</code>), then save this section to look again. If it is installed somewhere that is not on the PATH, give its full path below.
                {' '}
                <button className="link" onClick={() => void api.openExternal('https://github.com/Graphify-Labs/graphify')}>About graphify</button>
              </small>
            )}
            {graphTool?.found && <small>Running <code>{graphTool.command}</code>. Graphs are kept in Arbor's own data folder; nothing is written into a repository.</small>}
          </div>
          <label className="setting">
            <strong>graphify command</strong>
            <small>Leave empty to use the graphify found on the PATH, or give the full path of the program.</small>
            <input
              className="setting-wide"
              aria-label="graphify command"
              placeholder={api.platform === 'win32' ? 'C:\\Users\\you\\.local\\bin\\graphify.exe' : '/home/you/.local/bin/graphify'}
              value={graphPath}
              spellCheck={false}
              onChange={(event) => {
                setGraphPath(event.target.value)
                edited()
              }}
            />
          </label>
          <label className="setting">
            <strong>Graphs built in parallel</strong>
            <small>How many repositories graphify works on at the same time. Default 4, maximum {settings.maxGraphifyParallel}.</small>
            <input
              type="number"
              aria-label="Graphs built in parallel"
              min={1}
              max={settings.maxGraphifyParallel}
              value={graphParallel}
              onChange={(event) => {
                setGraphParallel(event.target.value)
                edited()
              }}
            />
          </label>
          <label className="setting setting-check">
            <input
              type="checkbox"
              checked={graphOnImport}
              onChange={(event) => {
                setGraphOnImport(event.target.checked)
                edited()
              }}
            />
            <span>
              <strong>Build graphs when importing</strong>
              <small>Repositories imported into a workspace get their code graph right away, in the background. Off by default: importing hundreds of repositories at once starts a long build.</small>
            </span>
          </label>
          <label className="setting setting-check">
            <input
              type="checkbox"
              checked={graphAuto}
              onChange={(event) => {
                setGraphAuto(event.target.checked)
                edited()
              }}
            />
            <span>
              <strong>Rebuild graphs after Git actions</strong>
              <small>When a commit, a pull, a checkout or a batch action in Arbor moves a repository to another commit, its code graph is built again in the background. Only graphs that already exist; changes made outside Arbor leave the graph marked stale. Off by default.</small>
            </span>
          </label>
          <label className="setting setting-check">
            <input
              type="checkbox"
              checked={graphLocal}
              onChange={(event) => {
                setGraphLocal(event.target.checked)
                edited()
              }}
            />
            <span>
              <strong>Keep graphify on this computer</strong>
              <small>Runs graphify without the credentials of cloud AI services (API keys and cloud profiles in the environment), so it has no account to send code to. Building a graph of code needs none of them.</small>
            </span>
          </label>
        </Section>

        <Section
          {...section('updates')}
          title="Updates"
          summary="Which releases this copy follows, and where it looks for them."
          problem={feedUrlProblem(feed)}
          onSave={() => void saveUpdates()}
          extra={feed.trim() ? <button onClick={() => { setFeed(''); edited() }}>Use the built-in feed</button> : undefined}
        >
          <label className="setting">
            <strong>Update channel</strong>
            <small>
              Stable follows the releases. Develop follows the build of every merged change, which comes first and may be unstable. This copy is a {buildChannel === 'latest' ? 'release' : `${buildChannel} build`}
              {shownChannel === 'latest' && buildChannel !== 'latest' && ', so it moves to Stable with the next release: Arbor never installs an older version'}.
              {updates && !updates.active && ' Only the AppImage and the Windows installer update themselves, so this copy ignores it.'}
            </small>
            <select
              value={shownChannel}
              onChange={(event) => {
                // Choosing the channel of the installed build goes back to following it.
                setChannel(event.target.value === buildChannel ? null : event.target.value)
                edited()
              }}
            >
              <option value="latest">Stable</option>
              <option value="develop">Develop</option>
              {shownChannel !== 'latest' && shownChannel !== 'develop' && <option value={shownChannel}>{shownChannel}</option>}
            </select>
          </label>
          <label className="setting">
            <strong>Update feed</strong>
            <small>
              Where this copy looks for new versions. Leave empty to use the feed it was published with
              {updates?.builtInUrl ? `: ${updates.builtInUrl}` : '.'} An address given here is used for either channel.
            </small>
            <input
              type="url"
              placeholder={updates?.builtInUrl ?? 'https://example.com/arbor/'}
              value={feed}
              spellCheck={false}
              onChange={(event) => {
                setFeed(event.target.value)
                edited()
              }}
            />
          </label>
        </Section>
      </div>
    </div>
  )
}
