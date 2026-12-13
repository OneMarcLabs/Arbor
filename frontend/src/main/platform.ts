// Platform decisions of the main process, kept free of Electron imports so they can be unit tested.
import { join, posix, win32 } from 'node:path'

export interface BackendCommand {
  file: string
  args: string[]
}

/**
 * Packaged builds ship a self-contained backend executable, so users need no .NET runtime.
 * During development the framework-dependent build in resources/backend runs through dotnet.
 */
export function backendCommand(isPackaged: boolean, appPath: string, resourcesPath: string, platform: NodeJS.Platform): BackendCommand {
  const name = 'Arbor.Host.JsonRpc'
  if (isPackaged) return { file: join(resourcesPath, 'backend', platform === 'win32' ? `${name}.exe` : name), args: [] }
  return { file: 'dotnet', args: [join(appPath, 'resources', 'backend', `${name}.dll`)] }
}

/**
 * Only the AppImage and the Windows installer can replace themselves. The .deb and .rpm
 * packages belong to the system package manager, so they are left alone.
 */
export function canSelfUpdate(isPackaged: boolean, platform: NodeJS.Platform, env: NodeJS.ProcessEnv): boolean {
  if (!isPackaged || env.ARBOR_DISABLE_UPDATES) return false
  return platform === 'win32' || Boolean(env.APPIMAGE)
}

/** The update channel of a version: its pre-release tag ("develop" in 0.0.6-develop.3), or "latest". */
export function updateChannel(version: string): string {
  const prerelease = /^\d+\.\d+\.\d+-([0-9A-Za-z]+)/.exec(version)
  return prerelease ? prerelease[1] : 'latest'
}

/** The feed URL a build was published with, read from its app-update.yml. */
export function builtInFeedUrl(appUpdateYml: string | null): string | null {
  const match = appUpdateYml && /^url:\s*['"]?([^'"\s]+)['"]?\s*$/m.exec(appUpdateYml)
  return match ? match[1] : null
}

/**
 * The feed of another channel, worked out from the feed this build was published with. On GitHub
 * Releases, releases are read from the latest release and develop builds from the rolling
 * "develop-channel" release. Anywhere else the channels are files side by side in one folder
 * (latest.yml, develop.yml), so the address stays the same.
 */
export function feedUrlForChannel(builtInUrl: string | null, channel: string): string | null {
  const github = builtInUrl && /^(https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/)(?:latest\/download|download\/[^/]+)\/$/.exec(builtInUrl)
  if (!github) return builtInUrl
  return channel === 'latest' ? `${github[1]}latest/download/` : `${github[1]}download/${channel}-channel/`
}

/**
 * A page of a code graph may only be a graph.html inside the graphs folder of the app's data.
 * Returns why a path is refused, or null when it may be opened.
 */
export function graphPageProblem(file: string, dataFolder: string, platform: NodeJS.Platform): string | null {
  const paths = platform === 'win32' ? win32 : posix
  if (typeof file !== 'string' || !paths.isAbsolute(file)) return 'Not the page of a code graph.'
  const inside = paths.relative(paths.join(dataFolder, 'graphs'), paths.normalize(file))
  const outside = inside === '' || inside.startsWith('..') || paths.isAbsolute(inside)
  return outside || paths.basename(file) !== 'graph.html' ? 'Not the page of a code graph.' : null
}

/**
 * What a graph page may load: files of the computer, which the checks above limit to the page
 * itself, what it carries inline, and the one drawing library it asks for.
 */
export function isGraphPageRequest(url: string): boolean {
  return url.startsWith('file://') || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('devtools://') || /^https:\/\/unpkg\.com\/vis-network@[\w.-]+\/[\w./-]+$/.test(url)
}
