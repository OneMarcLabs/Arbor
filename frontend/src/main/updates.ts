import { app, ipcMain } from 'electron'
import { autoUpdater } from 'electron-updater'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { builtInFeedUrl, canSelfUpdate, feedUrlForChannel, updateChannel } from './platform'

export interface UpdateInfo {
  /** Whether this copy can update itself (the AppImage and the Windows installer). */
  active: boolean
  /** The channel of the installed build: "latest" for a release, "develop" for a develop build. */
  channel: string
  /** The feed this build was published with; null when it has none, as in development. */
  builtInUrl: string | null
}

let listening = false

function builtIn(): string | null {
  try {
    return builtInFeedUrl(readFileSync(join(process.resourcesPath, 'app-update.yml'), 'utf8'))
  } catch {
    return null
  }
}

export function updateInfo(): UpdateInfo {
  return { active: canSelfUpdate(app.isPackaged, process.platform, process.env), channel: updateChannel(app.getVersion()), builtInUrl: builtIn() }
}

/**
 * Checks the feed once; a new version downloads in the background and installs on quit. The
 * channel from the settings replaces the channel of this build, and a custom feed from the
 * settings replaces the built-in one.
 */
export function checkForUpdates(customFeedUrl: string | null, chosenChannel: string | null = null): void {
  const info = updateInfo()
  if (!info.active) return
  if (!listening) {
    autoUpdater.on('error', (error) => console.warn(`Update check failed: ${error.message}`))
    listening = true
  }
  const channel = chosenChannel ?? info.channel
  const url = customFeedUrl ?? feedUrlForChannel(info.builtInUrl, channel)
  // Never an older version: a develop build that moves to the stable channel stays as it is
  // until a release newer than it comes out.
  autoUpdater.allowDowngrade = false
  // One byte range per request: GitHub's release storage answers 501 to several ranges in one
  // request, which turned every differential download into a full one.
  if (url) autoUpdater.setFeedURL({ provider: 'generic', url, channel, useMultipleRangeRequest: false })
  autoUpdater.checkForUpdatesAndNotify().catch((error: Error) => console.warn(`Update check failed: ${error.message}`))
}

export function registerUpdateIpc(): void {
  ipcMain.handle('updates:info', () => updateInfo())
  // Called after the feed or the channel is saved in the settings, so the change applies without a restart.
  ipcMain.handle('updates:apply', (_event, customFeedUrl: string | null, channel: string | null) => checkForUpdates(customFeedUrl, channel))
}
