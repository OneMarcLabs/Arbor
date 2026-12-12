import { useEffect, useState } from 'react'
import { api, errorMessage, rpc } from '../../api'
import { useUi } from '../../stores/ui'
import { applyTerminalFont } from '../repository/terminalSessions'
import { feedUrlProblem } from './feed'

interface Settings {
  batchConcurrency: number
  minBatchConcurrency: number
  maxBatchConcurrency: number
  updateFeedUrl: string | null
  offerMergeRequest: boolean
  updateChannel: string | null
  terminalShell: string | null
  terminalFont: string | null
}

// The value of the shell list that stands for a command line typed by the user.
const CUSTOM_SHELL = '__command__'

type UpdateInfo = Awaited<ReturnType<typeof api.updateInfo>>

export function SettingsView() {
  const showError = useUi((s) => s.showError)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [value, setValue] = useState('')
  const [feed, setFeed] = useState('')
  const [offer, setOffer] = useState(true)
  // null follows the channel of the installed build.
  const [channel, setChannel] = useState<string | null>(null)
  // null starts the default shell of the system.
  const [shell, setShell] = useState<string | null>(null)
  const [customShell, setCustomShell] = useState(false)
  const [font, setFont] = useState('')
  const [shells, setShells] = useState<{ name: string; isDefault: boolean }[]>([])
  const [updates, setUpdates] = useState<UpdateInfo | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    rpc<Settings>('GetSettings').then(
      (loaded) => {
        setSettings(loaded)
        setValue(String(loaded.batchConcurrency))
        setFeed(loaded.updateFeedUrl ?? '')
        setOffer(loaded.offerMergeRequest)
        setChannel(loaded.updateChannel)
        setFont(loaded.terminalFont ?? '')
        // A saved shell that is not one of the shells found here is a command line.
        void api.terminal.profiles().then((found) => {
          setShells(found)
          setShell(loaded.terminalShell)
          setCustomShell(loaded.terminalShell !== null && !found.some((profile) => profile.name === loaded.terminalShell))
        })
      },
      (error) => showError(errorMessage(error))
    )
    void api.updateInfo().then(setUpdates)
  }, [showError])

  if (!settings) return null

  const parsed = Number(value)
  const concurrencyValid = value !== '' && Number.isInteger(parsed) && parsed >= settings.minBatchConcurrency && parsed <= settings.maxBatchConcurrency
  const feedProblem = feedUrlProblem(feed)
  const valid = concurrencyValid && feedProblem === null
  const buildChannel = updates?.channel ?? 'latest'
  const shownChannel = channel ?? buildChannel
  const defaultShellName = shells.find((profile) => profile.isDefault)?.name

  const save = async () => {
    try {
      showError(null)
      const trimmed = feed.trim()
      const customFeed = trimmed ? (trimmed.endsWith('/') ? trimmed : `${trimmed}/`) : null
      const terminalShell = shell?.trim() || null
      const terminalFont = font.trim() || null
      await rpc('UpdateSettings', { batchConcurrency: parsed, updateFeedUrl: customFeed, offerMergeRequest: offer, updateChannel: channel, terminalShell, terminalFont })
      // Open terminals take the font now; the shell is for the terminals opened from here on.
      applyTerminalFont(terminalFont)
      // Applies the feed and the channel now, so the next check does not wait for a restart.
      await api.applyUpdateFeed(customFeed, channel)
      setFeed(customFeed ?? '')
      setSaved(true)
    } catch (error) {
      showError(errorMessage(error))
    }
  }

  return (
    <div className="accounts settings">
      <div className="toolbar">
        <h2>Settings</h2>
      </div>
      <div className="account-list">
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
              setSaved(false)
            }}
          />
        </label>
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
              setSaved(false)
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
              setSaved(false)
            }}
          />
        </label>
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
              setSaved(false)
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
              aria-label="Terminal shell command"
              placeholder={api.platform === 'win32' ? '"C:\\Program Files\\Git\\bin\\bash.exe" --login -i' : '/usr/bin/fish --login'}
              value={shell ?? ''}
              spellCheck={false}
              onChange={(event) => {
                setShell(event.target.value)
                setSaved(false)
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
            aria-label="Terminal font"
            placeholder="FiraCode Nerd Font Mono"
            value={font}
            spellCheck={false}
            onChange={(event) => {
              setFont(event.target.value)
              setSaved(false)
            }}
          />
        </label>
        <label className="setting setting-check">
          <input
            type="checkbox"
            checked={offer}
            onChange={(event) => {
              setOffer(event.target.checked)
              setSaved(false)
            }}
          />
          <span>
            <strong>Offer to push and open a merge request after a commit</strong>
            <small>On work branches (not main, master, develop and the like), the message after a commit has Push and Push and open merge request buttons.</small>
          </span>
        </label>
        <div className="setting-actions">
          <button className="primary" disabled={!valid} onClick={() => void save()}>Save</button>
          {saved && <span className="muted">Saved</span>}
          {feed.trim() && <button onClick={() => { setFeed(''); setSaved(false) }}>Use the built-in feed</button>}
          {!concurrencyValid && <span className="danger-text">Enter a whole number from {settings.minBatchConcurrency} to {settings.maxBatchConcurrency}.</span>}
          {feedProblem && <span className="danger-text">{feedProblem}</span>}
        </div>
      </div>
    </div>
  )
}
