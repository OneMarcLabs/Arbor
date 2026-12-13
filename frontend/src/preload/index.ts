import { contextBridge, ipcRenderer } from 'electron'

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: unknown, payload: T) => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api = {
  rpc: (useCase: string, input: unknown, cancelKey?: string): Promise<unknown> => ipcRenderer.invoke('rpc', useCase, input, cancelKey),
  cancel: (cancelKey: string) => ipcRenderer.send('rpc:cancel', cancelKey),
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke('folder:pick'),
  showFolder: (folder: string): Promise<void> => ipcRenderer.invoke('folder:show', folder),
  platform: process.platform,
  pickRulesFile: (title: string): Promise<string | null> => ipcRenderer.invoke('file:pick', title),
  copy: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:write', text),
  appVersion: (): Promise<string> => ipcRenderer.invoke('app:version'),
  updateInfo: (): Promise<{ active: boolean; channel: string; builtInUrl: string | null }> => ipcRenderer.invoke('updates:info'),
  applyUpdateFeed: (customFeedUrl: string | null, channel: string | null): Promise<void> => ipcRenderer.invoke('updates:apply', customFeedUrl, channel),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('external:open', url),
  openGraph: (file: string, title: string): Promise<void> => ipcRenderer.invoke('graphs:open', file, title),
  onBatchProgress: (listener: (progress: unknown) => void) => subscribe('batch:progress', listener),
  onBackendExit: (listener: (detail: string) => void) => subscribe('backend:exit', listener),
  terminal: {
    profiles: (): Promise<{ name: string; isDefault: boolean }[]> => ipcRenderer.invoke('term:profiles'),
    create: (cwd: string, cols: number, rows: number, shell?: string | null): Promise<{ id: number; shell: string }> => ipcRenderer.invoke('term:create', cwd, cols, rows, shell),
    input: (id: number, data: string) => ipcRenderer.send('term:input', id, data),
    resize: (id: number, cols: number, rows: number) => ipcRenderer.send('term:resize', id, cols, rows),
    kill: (id: number) => ipcRenderer.send('term:kill', id),
    onData: (listener: (id: number, data: string) => void) => {
      const handler = (_event: unknown, id: number, data: string) => listener(id, data)
      ipcRenderer.on('term:data', handler)
      return () => ipcRenderer.removeListener('term:data', handler)
    },
    onExit: (listener: (id: number) => void) => {
      const handler = (_event: unknown, id: number) => listener(id)
      ipcRenderer.on('term:exit', handler)
      return () => ipcRenderer.removeListener('term:exit', handler)
    }
  }
}

contextBridge.exposeInMainWorld('arbor', api)

export type ArborApi = typeof api
