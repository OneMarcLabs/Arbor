import { spawn, type ChildProcess } from 'node:child_process'
import { CancellationTokenSource, createMessageConnection, StreamMessageReader, StreamMessageWriter, type MessageConnection } from 'vscode-jsonrpc/node'
import type { BackendCommand } from './platform'

export interface BackendEvents {
  onBatchProgress: (progress: unknown) => void
  onExit: (detail: string) => void
}

/** Owns the .NET backend process and the JSON-RPC connection to it. */
export class BackendClient {
  private readonly process: ChildProcess
  private readonly connection: MessageConnection
  private readonly cancellations = new Map<string, CancellationTokenSource>()
  private stopping = false

  constructor(command: BackendCommand, events: BackendEvents) {
    this.process = spawn(command.file, command.args, { stdio: ['pipe', 'pipe', 'pipe'] })

    let stderr = ''
    this.process.stderr!.on('data', (chunk) => (stderr = `${stderr}${chunk}`.slice(-4000)))
    this.process.on('error', (error) => events.onExit(error.message))
    this.process.on('exit', (code) => {
      if (!this.stopping) events.onExit(`The backend stopped unexpectedly (code ${code}). ${stderr}`.trim())
    })

    this.connection = createMessageConnection(new StreamMessageReader(this.process.stdout!), new StreamMessageWriter(this.process.stdin!))
    this.connection.onNotification('batch.progress', (progress: unknown) => events.onBatchProgress(Array.isArray(progress) ? progress[0] : progress))
    this.connection.listen()
  }

  async invoke(useCase: string, input: unknown, cancelKey?: string): Promise<unknown> {
    if (!cancelKey) return this.connection.sendRequest('invoke', useCase, input)

    const source = new CancellationTokenSource()
    this.cancellations.set(cancelKey, source)
    try {
      return await this.connection.sendRequest('invoke', useCase, input, source.token)
    } finally {
      this.cancellations.delete(cancelKey)
    }
  }

  cancel(cancelKey: string): void {
    this.cancellations.get(cancelKey)?.cancel()
  }

  stop(): void {
    this.stopping = true
    this.connection.dispose()
    this.process.kill()
  }
}
