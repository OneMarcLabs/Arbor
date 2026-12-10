import { app, ipcMain } from 'electron'
import { autoUpdater } from 'electron-updater'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { builtInFeedUrl, canSelfUpdate, updateChannel } from './platform'

export interface UpdateInfo {
  /** Whether this copy can update itself (the AppImage and the Windows installer). */
  active: boolean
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
 * Checks the feed once; a new version downloads in the background and installs on quit. A custom
 * feed from the settings replaces the built-in one and keeps the channel of this build.
 */
export function checkForUpdates(customFeedUrl: string | null): void {
  const info = updateInfo()
  if (!info.active) return
  if (!listening) {
    autoUpdater.on('error', (error) => console.warn(`Update check failed: ${error.message}`))
    listening = true
  }
  const url = customFeedUrl ?? info.builtInUrl
  if (url) autoUpdater.setFeedURL({ provider: 'generic', url, channel: info.channel })
  autoUpdater.checkForUpdatesAndNotify().catch((error: Error) => console.warn(`Update check failed: ${error.message}`))
}

export function registerUpdateIpc(): void {
  ipcMain.handle('updates:info', () => updateInfo())
  // Called after the feed is saved in the settings, so the change applies without a restart.
  ipcMain.handle('updates:apply', (_event, customFeedUrl: string | null) => checkForUpdates(customFeedUrl))
}
