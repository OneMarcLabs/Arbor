import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import { stat } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { BackendClient } from './backend'
import { integrateAppImage } from './desktopEntry'
import { registerGraphViewIpc } from './graphView'
import { backendCommand } from './platform'
import { killAllTerminals, registerTerminalIpc } from './terminals'
import { checkForUpdates, registerUpdateIpc } from './updates'

let backend: BackendClient

function broadcast(channel: string, payload: unknown): void {
  BrowserWindow.getAllWindows().forEach((window) => window.webContents.send(channel, payload))
}

function registerIpc(): void {
  ipcMain.handle('rpc', (_event, useCase: string, input: unknown, cancelKey?: string) => backend.invoke(useCase, input, cancelKey))
  ipcMain.on('rpc:cancel', (_event, cancelKey: string) => backend.cancel(cancelKey))
  ipcMain.handle('clipboard:write', (_event, text: string) => clipboard.writeText(text))
  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('external:open', (_event, url: string) => {
    // The address comes from repository configuration, so only web links may leave the app.
    const target = new URL(url)
    if (target.protocol !== 'https:' && target.protocol !== 'http:') throw new Error(`Refusing to open ${target.protocol} links.`)
    return shell.openExternal(target.href)
  })
  ipcMain.handle('folder:show', async (_event, folder: string) => {
    // Only existing folders open in the file manager: never files, which the system would run.
    if (!isAbsolute(folder) || !(await stat(folder).catch(() => null))?.isDirectory()) throw new Error(`Folder not found: ${folder}`)
    const problem = await shell.openPath(folder)
    if (problem) throw new Error(problem)
  })
  ipcMain.handle('folder:pick', async (event) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, { properties: ['openDirectory', 'createDirectory'] })
    return result.canceled ? null : result.filePaths[0]
  })
  ipcMain.handle('file:pick', async (event, title: string) => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, {
      title,
      properties: ['openFile'],
      filters: [{ name: 'Arbor rules', extensions: ['json', 'jsonc'] }, { name: 'All files', extensions: ['*'] }]
    })
    return result.canceled ? null : result.filePaths[0]
  })
  registerTerminalIpc()
  registerUpdateIpc()
  registerGraphViewIpc()
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1560,
    height: 960,
    title: 'Arbor',
    backgroundColor: '#0e1116',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  const repo = app.commandLine.getSwitchValue('repo')
  const search = repo ? `repo=${encodeURIComponent(resolve(repo))}` : ''
  if (process.env.ELECTRON_RENDERER_URL) void window.loadURL(`${process.env.ELECTRON_RENDERER_URL}?${search}`)
  else void window.loadFile(join(__dirname, '../renderer/index.html'), { search })
}

app.whenReady().then(() => {
  backend = new BackendClient(backendCommand(app.isPackaged, app.getAppPath(), process.resourcesPath, process.platform), {
    onBatchProgress: (progress) => broadcast('batch:progress', progress),
    onExit: (detail) => broadcast('backend:exit', detail)
  })
  registerIpc()
  createWindow()
  // The feed and the channel may be set in the settings; without readable settings the build's own are used.
  void backend
    .invoke('GetSettings', {})
    .then((settings) => {
      const { updateFeedUrl, updateChannel } = settings as { updateFeedUrl?: string | null; updateChannel?: string | null }
      checkForUpdates(updateFeedUrl ?? null, updateChannel ?? null)
    })
    .catch(() => checkForUpdates(null))
  integrateAppImage().catch((error: Error) => console.warn(`Could not add Arbor to the applications menu: ${error.message}`))
})

app.on('window-all-closed', () => {
  killAllTerminals()
  backend?.stop()
  app.quit()
})
