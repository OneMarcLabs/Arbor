import type { ArborApi } from '../../preload/index'

declare global {
  interface Window {
    arbor: ArborApi
  }
}

export const api = window.arbor

export function errorMessage(error: unknown): string {
  return (error as Error).message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')
}

export function rpc<T = void>(useCase: string, input: object = {}, cancelKey?: string): Promise<T> {
  return api.rpc(useCase, input, cancelKey) as Promise<T>
}
