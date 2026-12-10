// Adds a running AppImage to the Linux applications menu. Kept free of Electron imports so it can be unit tested.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Marks entries Arbor wrote itself; entries without it were made or edited by hand and are left alone. */
export const MANAGED_KEY = 'X-Arbor-Managed=true'

const ICON = join('usr', 'share', 'icons', 'hicolor', '512x512', 'apps', 'arbor.png')

export interface DesktopPaths {
  entry: string
  icon: string
}

export function desktopPaths(env: NodeJS.ProcessEnv, home: string): DesktopPaths {
  const data = env.XDG_DATA_HOME || join(home, '.local', 'share')
  return { entry: join(data, 'applications', 'arbor.desktop'), icon: join(data, 'icons', 'hicolor', '512x512', 'apps', 'arbor.png') }
}

/**
 * Exec quotes the path so folders with spaces work. Inside quotes the specification escapes " ` $ \
 * with a backslash, and string values escape that backslash again, hence two in the file.
 */
export function desktopEntry(appImage: string): string {
  const quoted = `"${appImage.replace(/(["`$\\])/g, '\\\\$1')}"`
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Arbor',
    'Comment=Git client for platforms made of many repositories',
    `Exec=${quoted} %U`,
    'Icon=arbor',
    'Terminal=false',
    'Categories=Development;RevisionControl;',
    'StartupWMClass=arbor',
    MANAGED_KEY,
    ''
  ].join('\n')
}

/** What to do with the entry: write it when missing or stale, and never touch one made by hand. */
export function entryAction(current: string | null, wanted: string): 'write' | 'keep' {
  if (current === null) return 'write'
  if (!current.includes(MANAGED_KEY)) return 'keep'
  return current === wanted ? 'keep' : 'write'
}

/** Creates or refreshes the menu entry of the running AppImage. Returns what it did, for logging. */
export async function integrateAppImage(env: NodeJS.ProcessEnv = process.env, home: string = homedir()): Promise<string> {
  const appImage = env.APPIMAGE
  const appDir = env.APPDIR
  if (process.platform !== 'linux' || !appImage || !appDir || env.ARBOR_NO_DESKTOP_ENTRY) return 'skipped'

  const paths = desktopPaths(env, home)
  const wanted = desktopEntry(appImage)
  const current = await readFile(paths.entry, 'utf8').catch(() => null)
  if (current !== null && !current.includes(MANAGED_KEY)) return 'kept a hand-made entry'

  // The icon is refreshed on its own, so an update that changes it reaches existing entries too.
  const iconChanged = await refreshIcon(join(appDir, ICON), paths.icon)
  if (entryAction(current, wanted) === 'keep') return iconChanged ? 'updated the icon' : 'up to date'

  await mkdir(dirname(paths.entry), { recursive: true })
  await writeFile(paths.entry, wanted)
  return current === null ? 'created' : 'updated'
}

async function refreshIcon(source: string, target: string): Promise<boolean> {
  const [wanted, current] = await Promise.all([readFile(source), readFile(target).catch(() => null)])
  if (current?.equals(wanted)) return false
  await mkdir(dirname(target), { recursive: true })
  await copyFile(source, target)
  return true
}
