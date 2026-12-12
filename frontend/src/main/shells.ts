// The shells a terminal can start, kept free of Electron and of the file system so they can be unit tested.
import { posix, win32 } from 'node:path'

export interface ShellProfile {
  /** What the user sees and what the settings keep, for example "zsh" or "Git Bash". */
  name: string
  file: string
  args: string[]
  /** The one a terminal starts when nothing else was chosen. */
  isDefault: boolean
}

/** What the profiles need to know about the computer. */
export interface ShellProbe {
  exists: (path: string) => boolean
  /** The content of /etc/shells, or null when it cannot be read. */
  shellsFile: () => string | null
}

// Listed in /etc/shells, but not something to type commands into.
const NOT_INTERACTIVE = new Set(['nologin', 'false', 'true', 'sync', 'git-shell', 'tmux', 'screen', 'rbash'])

function unixProfiles(env: NodeJS.ProcessEnv, probe: ShellProbe): ShellProfile[] {
  const preferred = env.SHELL || '/bin/bash'
  const listed = (probe.shellsFile() ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('/') && probe.exists(line))
  // The same shell is often listed under /bin and /usr/bin: one entry per name, the user's own first.
  const byName = new Map<string, string>()
  for (const file of [preferred, ...listed]) {
    const name = posix.basename(file)
    if (!NOT_INTERACTIVE.has(name) && !byName.has(name)) byName.set(name, file)
  }
  return [...byName].map(([name, file]) => ({ name, file, args: [], isDefault: file === preferred }))
}

function windowsProfiles(env: NodeJS.ProcessEnv, probe: ShellProbe): ShellProfile[] {
  const root = env.SystemRoot ?? env.SYSTEMROOT ?? 'C:\\Windows'
  const programs = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA ? win32.join(env.LOCALAPPDATA, 'Programs') : undefined].filter((folder): folder is string => Boolean(folder))
  const onPath = (file: string) => (env.Path ?? env.PATH ?? '').split(';').filter(Boolean).map((folder) => win32.join(folder, file))
  const first = (candidates: string[]) => candidates.find((candidate) => probe.exists(candidate))

  const found: [string, string | undefined, string[]][] = [
    ['PowerShell', first([...programs.map((folder) => win32.join(folder, 'PowerShell', '7', 'pwsh.exe')), ...onPath('pwsh.exe')]), []],
    ['Windows PowerShell', first([win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')]), []],
    ['Command Prompt', first([env.ComSpec ?? '', win32.join(root, 'System32', 'cmd.exe')].filter(Boolean)), []],
    // Git Bash is not on the PATH under a name of its own; it lives where Git for Windows was installed.
    ['Git Bash', first(programs.map((folder) => win32.join(folder, 'Git', 'bin', 'bash.exe'))), ['--login', '-i']],
    ['WSL', first([win32.join(root, 'System32', 'wsl.exe')]), []],
  ]
  const profiles = found.filter((entry): entry is [string, string, string[]] => entry[1] !== undefined).map(([name, file, args]) => ({ name, file, args, isDefault: name === 'Windows PowerShell' }))
  // Windows PowerShell comes with the system; on the odd computer without it, the first one found is the default.
  if (profiles.length > 0 && !profiles.some((profile) => profile.isDefault)) profiles[0].isDefault = true
  return profiles
}

/** The shells found on this computer. */
export function shellProfiles(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, probe: ShellProbe): ShellProfile[] {
  return platform === 'win32' ? windowsProfiles(env, probe) : unixProfiles(env, probe)
}

/** Splits a command line into the program and its arguments; quotes keep a path with spaces together. */
export function splitCommandLine(line: string): string[] {
  const parts: string[] = []
  for (const match of line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) parts.push(match[1] ?? match[2] ?? match[3])
  return parts
}

const fileName = (file: string) => (file.split(/[\\/]/).pop() ?? file).replace(/\.(exe|cmd|bat)$/i, '') || file

/**
 * The shell a new terminal starts. ARBOR_SHELL, used by the tests, wins over everything. A request
 * is the name of a profile or, failing that, a command line; without one it is the default profile.
 */
export function resolveShell(requested: string | null | undefined, platform: NodeJS.Platform, env: NodeJS.ProcessEnv, probe: ShellProbe): Omit<ShellProfile, 'isDefault'> {
  if (env.ARBOR_SHELL) return { name: fileName(env.ARBOR_SHELL), file: env.ARBOR_SHELL, args: [] }
  const profiles = shellProfiles(platform, env, probe)
  const wanted = requested?.trim()
  if (wanted) {
    const profile = profiles.find((item) => item.name.toLowerCase() === wanted.toLowerCase())
    if (profile) return profile
    const [file, ...args] = splitCommandLine(wanted)
    if (file) return { name: fileName(file), file, args }
  }
  const fallback = platform === 'win32' ? 'powershell.exe' : env.SHELL || '/bin/bash'
  return profiles.find((profile) => profile.isDefault) ?? { name: fileName(fallback), file: fallback, args: [] }
}
