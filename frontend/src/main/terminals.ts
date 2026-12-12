import { ipcMain } from 'electron'
import * as pty from 'node-pty'
import { defaultShell } from './platform'

const terminals = new Map<number, pty.IPty>()
let nextId = 1

export function registerTerminalIpc(): void {
  ipcMain.handle('term:create', (event, cwd: string, cols: number, rows: number) => {
    const id = nextId++
    const terminal = pty.spawn(defaultShell(process.platform, process.env), [], { cwd, cols: Math.max(2, Math.floor(cols) || 80), rows: Math.max(1, Math.floor(rows) || 24), env: process.env as Record<string, string> })
    terminals.set(id, terminal)
    terminal.onData((data) => {
      if (!event.sender.isDestroyed()) event.sender.send('term:data', id, data)
    })
    terminal.onExit(() => terminals.delete(id))
    return id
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
