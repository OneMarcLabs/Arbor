import { ipcMain } from 'electron'
import * as pty from 'node-pty'
import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { resolveShell, shellProfiles, type ShellProbe } from './shells'

const terminals = new Map<number, pty.IPty>()

const probe: ShellProbe = {
  exists: existsSync,
  shellsFile: () => {
    try {
      return readFileSync('/etc/shells', 'utf8')
    } catch {
      return null
    }
  }
}
let nextId = 1

export function registerTerminalIpc(): void {
  // The names are enough for the window: it asks for a shell by name, or by the command line from the settings.
  ipcMain.handle('term:profiles', () => shellProfiles(process.platform, process.env, probe).map(({ name, isDefault }) => ({ name, isDefault })))

  ipcMain.handle('term:create', (event, cwd: string, cols: number, rows: number, requested?: string | null) => {
    const shell = resolveShell(requested, process.platform, process.env, probe)
    // A shell that is not there would end at once and take its tab with it, without a word.
    if (isAbsolute(shell.file) && !existsSync(shell.file)) throw new Error(`The shell was not found: ${shell.file}`)
    const id = nextId++
    const terminal = pty.spawn(shell.file, shell.args, { cwd, cols: Math.max(2, Math.floor(cols) || 80), rows: Math.max(1, Math.floor(rows) || 24), env: process.env as Record<string, string> })
    terminals.set(id, terminal)
    terminal.onData((data) => {
      if (!event.sender.isDestroyed()) event.sender.send('term:data', id, data)
    })
    // A shell that ends on its own (exit, Ctrl+D) tells the window, which closes its tab.
    terminal.onExit(() => {
      if (terminals.delete(id) && !event.sender.isDestroyed()) event.sender.send('term:exit', id)
    })
    return { id, shell: shell.name }
  })

  ipcMain.on('term:input', (_event, id: number, data: string) => terminals.get(id)?.write(data))
  ipcMain.on('term:resize', (_event, id: number, cols: number, rows: number) => terminals.get(id)?.resize(cols, rows))
  ipcMain.on('term:kill', (_event, id: number) => {
    terminals.get(id)?.kill()
    terminals.delete(id)
  })
}

export function killAllTerminals(): void {
  terminals.forEach((terminal) => terminal.kill())
  terminals.clear()
}
