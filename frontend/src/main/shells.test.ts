import { describe, expect, it } from 'vitest'
import { resolveShell, shellProfiles, splitCommandLine, type ShellProbe } from './shells'

const probe = (files: string[], shells: string | null = null): ShellProbe => ({ exists: (path) => files.includes(path), shellsFile: () => shells })

const LINUX_SHELLS = '# /etc/shells\n/bin/sh\n/bin/bash\n/usr/bin/bash\n/usr/bin/zsh\n/bin/zsh\n/usr/sbin/nologin\n/usr/bin/tmux\n/usr/bin/fish\n'
const linux = probe(['/bin/sh', '/bin/bash', '/usr/bin/bash', '/usr/bin/zsh', '/bin/zsh', '/usr/sbin/nologin', '/usr/bin/tmux'], LINUX_SHELLS)

const WINDOWS_ENV = { SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local', ComSpec: 'C:\\Windows\\System32\\cmd.exe', Path: 'C:\\Windows;C:\\tools' }
const POWERSHELL = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
const GIT_BASH = 'C:\\Program Files\\Git\\bin\\bash.exe'

describe('shellProfiles', () => {
  it('lists the installed shells of /etc/shells once each, the user\'s own first and as the default', () => {
    const profiles = shellProfiles('linux', { SHELL: '/usr/bin/zsh' }, linux)
    expect(profiles.map((profile) => profile.name)).toEqual(['zsh', 'sh', 'bash'])
    expect(profiles[0]).toEqual({ name: 'zsh', file: '/usr/bin/zsh', args: [], isDefault: true })
    expect(profiles.filter((profile) => profile.isDefault)).toHaveLength(1)
  })

  it('still offers the user\'s shell when /etc/shells cannot be read', () => {
    expect(shellProfiles('linux', { SHELL: '/usr/bin/fish' }, probe([]))).toEqual([{ name: 'fish', file: '/usr/bin/fish', args: [], isDefault: true }])
    expect(shellProfiles('darwin', {}, probe([]))[0].file).toBe('/bin/bash')
  })

  it('finds the Windows shells that are installed, with Windows PowerShell as the default', () => {
    const profiles = shellProfiles('win32', WINDOWS_ENV, probe([POWERSHELL, 'C:\\Windows\\System32\\cmd.exe', GIT_BASH, 'C:\\tools\\pwsh.exe']))
    expect(profiles.map((profile) => profile.name)).toEqual(['PowerShell', 'Windows PowerShell', 'Command Prompt', 'Git Bash'])
    expect(profiles.find((profile) => profile.isDefault)?.name).toBe('Windows PowerShell')
    expect(profiles.find((profile) => profile.name === 'PowerShell')?.file).toBe('C:\\tools\\pwsh.exe')
    expect(profiles.find((profile) => profile.name === 'Git Bash')).toMatchObject({ file: GIT_BASH, args: ['--login', '-i'] })
  })

  it('finds Git Bash in a per-user installation and WSL when it is there', () => {
    const userGit = 'C:\\Users\\me\\AppData\\Local\\Programs\\Git\\bin\\bash.exe'
    const names = shellProfiles('win32', WINDOWS_ENV, probe([POWERSHELL, userGit, 'C:\\Windows\\System32\\wsl.exe'])).map((profile) => profile.name)
    expect(names).toEqual(['Windows PowerShell', 'Git Bash', 'WSL'])
  })
})

describe('splitCommandLine', () => {
  it('keeps a quoted path with spaces together', () => {
    expect(splitCommandLine('"C:\\Program Files\\Git\\bin\\bash.exe" --login -i')).toEqual(['C:\\Program Files\\Git\\bin\\bash.exe', '--login', '-i'])
    expect(splitCommandLine("/usr/bin/fish  -C 'echo hi'")).toEqual(['/usr/bin/fish', '-C', 'echo hi'])
    expect(splitCommandLine('  ')).toEqual([])
  })
})

describe('resolveShell', () => {
  it('starts the default profile when nothing is asked for', () => {
    expect(resolveShell(null, 'linux', { SHELL: '/usr/bin/zsh' }, linux)).toMatchObject({ name: 'zsh', file: '/usr/bin/zsh' })
    expect(resolveShell('  ', 'win32', WINDOWS_ENV, probe([POWERSHELL]))).toMatchObject({ name: 'Windows PowerShell', file: POWERSHELL })
  })

  it('takes a profile by name, whatever its case', () => {
    expect(resolveShell('BASH', 'linux', { SHELL: '/usr/bin/zsh' }, linux)).toMatchObject({ name: 'bash', file: '/bin/bash' })
    expect(resolveShell('git bash', 'win32', WINDOWS_ENV, probe([POWERSHELL, GIT_BASH]))).toMatchObject({ file: GIT_BASH, args: ['--login', '-i'] })
  })

  it('takes anything else as a command line', () => {
    expect(resolveShell('/opt/nu/bin/nu --login', 'linux', { SHELL: '/usr/bin/zsh' }, linux)).toEqual({ name: 'nu', file: '/opt/nu/bin/nu', args: ['--login'] })
  })

  it('lets ARBOR_SHELL win, and falls back to a plain shell when nothing was found', () => {
    expect(resolveShell('bash', 'linux', { SHELL: '/usr/bin/zsh', ARBOR_SHELL: '/bin/sh' }, linux)).toEqual({ name: 'sh', file: '/bin/sh', args: [] })
    expect(resolveShell(null, 'win32', {}, probe([]))).toEqual({ name: 'powershell', file: 'powershell.exe', args: [] })
  })
})
