import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { desktopEntry, desktopPaths, entryAction, integrateAppImage, MANAGED_KEY } from './desktopEntry'

describe('desktopEntry', () => {
  it('quotes the AppImage path for Exec and marks the entry as managed', () => {
    const entry = desktopEntry('/home/u/My Apps/Arbor "x".AppImage')
    expect(entry).toContain('Exec="/home/u/My Apps/Arbor \\\\"x\\\\".AppImage" %U')
    expect(entry).toContain('StartupWMClass=arbor')
    expect(entry).toContain(MANAGED_KEY)
  })
})

describe('desktopPaths', () => {
  it('follows XDG_DATA_HOME and falls back to ~/.local/share', () => {
    expect(desktopPaths({ XDG_DATA_HOME: '/data' }, '/home/u').entry).toBe(join('/data', 'applications', 'arbor.desktop'))
    expect(desktopPaths({}, '/home/u').icon).toBe(join('/home/u', '.local', 'share', 'icons', 'hicolor', '512x512', 'apps', 'arbor.png'))
  })
})

describe('entryAction', () => {
  const wanted = desktopEntry('/apps/Arbor.AppImage')
  it('writes a missing or stale managed entry and keeps a current one', () => {
    expect(entryAction(null, wanted)).toBe('write')
    expect(entryAction(desktopEntry('/old/Arbor.AppImage'), wanted)).toBe('write')
    expect(entryAction(wanted, wanted)).toBe('keep')
  })

  it('never touches an entry made by hand', () => {
    expect(entryAction('[Desktop Entry]\nExec=/somewhere/else\n', wanted)).toBe('keep')
  })
})

describe('integrateAppImage', () => {
  it.runIf(process.platform === 'linux')('creates the entry and icon, then updates it when the AppImage moves', async () => {
    const root = await mkdtemp(join(tmpdir(), 'arbor-desktop-'))
    const appDir = join(root, 'mount')
    await mkdir(join(appDir, 'usr/share/icons/hicolor/512x512/apps'), { recursive: true })
    await writeFile(join(appDir, 'usr/share/icons/hicolor/512x512/apps/arbor.png'), 'png')
    const env = { APPDIR: appDir, XDG_DATA_HOME: join(root, 'data') }
    const paths = desktopPaths(env, root)

    expect(await integrateAppImage({ ...env, APPIMAGE: '/a/Arbor.AppImage' }, root)).toBe('created')
    expect(await readFile(paths.icon, 'utf8')).toBe('png')
    expect(await integrateAppImage({ ...env, APPIMAGE: '/a/Arbor.AppImage' }, root)).toBe('up to date')
    await writeFile(join(appDir, 'usr/share/icons/hicolor/512x512/apps/arbor.png'), 'new png')
    expect(await integrateAppImage({ ...env, APPIMAGE: '/a/Arbor.AppImage' }, root)).toBe('updated the icon')
    expect(await readFile(paths.icon, 'utf8')).toBe('new png')
    expect(await integrateAppImage({ ...env, APPIMAGE: '/b/Arbor.AppImage' }, root)).toBe('updated')
    expect(await readFile(paths.entry, 'utf8')).toContain('Exec="/b/Arbor.AppImage" %U')
    expect(await integrateAppImage({ ...env, APPIMAGE: '/b/Arbor.AppImage', ARBOR_NO_DESKTOP_ENTRY: '1' }, root)).toBe('skipped')
    expect(await integrateAppImage({ APPDIR: appDir, XDG_DATA_HOME: env.XDG_DATA_HOME }, root)).toBe('skipped')

    await writeFile(paths.entry, '[Desktop Entry]\nExec=custom\n')
    await writeFile(paths.icon, 'my own icon')
    expect(await integrateAppImage({ ...env, APPIMAGE: '/c/Arbor.AppImage' }, root)).toBe('kept a hand-made entry')
    expect(await readFile(paths.icon, 'utf8')).toBe('my own icon')
  })
})
