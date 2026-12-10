export const shortHash = (hash: string) => hash.slice(0, 8)

export const formatTime = (seconds: number) => new Date(seconds * 1000).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })

export const baseName = (path: string) => path.split('/').pop() ?? path
