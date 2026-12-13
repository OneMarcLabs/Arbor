import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { backendCommand, builtInFeedUrl, canSelfUpdate, graphPageProblem, isGraphPageRequest, updateChannel, feedUrlForChannel } from './platform'

describe('backendCommand', () => {
  it('runs the self-contained executable from the resources of a packaged app', () => {
    expect(backendCommand(true, '/app.asar', '/opt/Arbor/resources', 'linux')).toEqual({ file: join('/opt/Arbor/resources', 'backend', 'Arbor.Host.JsonRpc'), args: [] })
    expect(backendCommand(true, '/app.asar', '/opt/Arbor/resources', 'win32').file).toBe(join('/opt/Arbor/resources', 'backend', 'Arbor.Host.JsonRpc.exe'))
  })

  it('runs the development build through dotnet', () => {
    expect(backendCommand(false, '/src/frontend', '/unused', 'linux')).toEqual({ file: 'dotnet', args: [join('/src/frontend', 'resources', 'backend', 'Arbor.Host.JsonRpc.dll')] })
  })
})

describe('canSelfUpdate', () => {
  it('updates only the AppImage and the Windows installer', () => {
    expect(canSelfUpdate(true, 'linux', { APPIMAGE: '/home/u/Arbor.AppImage' })).toBe(true)
    expect(canSelfUpdate(true, 'win32', {})).toBe(true)
    expect(canSelfUpdate(true, 'linux', {})).toBe(false)
  })

  it('never updates development runs or when disabled', () => {
    expect(canSelfUpdate(false, 'win32', {})).toBe(false)
    expect(canSelfUpdate(true, 'win32', { ARBOR_DISABLE_UPDATES: '1' })).toBe(false)
  })
})

describe('updateChannel', () => {
  it('uses the pre-release tag of the version, or latest for releases', () => {
    expect(updateChannel('0.0.6-develop.21')).toBe('develop')
    expect(updateChannel('1.2.3-beta.1')).toBe('beta')
    expect(updateChannel('0.0.5')).toBe('latest')
  })
})

describe('builtInFeedUrl', () => {
  it('reads the url from app-update.yml', () => {
    expect(builtInFeedUrl('provider: generic\nurl: https://feed.example.com/arbor/\nchannel: develop\n')).toBe('https://feed.example.com/arbor/')
    expect(builtInFeedUrl("url: 'https://feed.example.com/a/'\n")).toBe('https://feed.example.com/a/')
    expect(builtInFeedUrl(null)).toBeNull()
    expect(builtInFeedUrl('provider: generic\n')).toBeNull()
  })
})

describe('feedUrlForChannel', () => {
  const stable = 'https://github.com/acme/arbor/releases/latest/download/'
  const develop = 'https://github.com/acme/arbor/releases/download/develop-channel/'

  it('moves between the latest release and the develop release on GitHub', () => {
    expect(feedUrlForChannel(stable, 'develop')).toBe(develop)
    expect(feedUrlForChannel(develop, 'latest')).toBe(stable)
    expect(feedUrlForChannel(stable, 'latest')).toBe(stable)
    expect(feedUrlForChannel(develop, 'develop')).toBe(develop)
  })

  it('keeps the address of any other feed, where channels sit side by side', () => {
    expect(feedUrlForChannel('https://feed.example.com/arbor/', 'develop')).toBe('https://feed.example.com/arbor/')
    expect(feedUrlForChannel(null, 'develop')).toBeNull()
  })
})

describe('graphPageProblem', () => {
  it('accepts a graph page inside the graphs folder of the data', () => {
    expect(graphPageProblem('/home/me/.config/arbor/graphs/w1/core-abc/graph.html', '/home/me/.config/arbor', 'linux')).toBeNull()
    expect(graphPageProblem('C:\\Users\\me\\AppData\\Roaming\\arbor\\graphs\\w1\\core-abc\\graph.html', 'C:\\Users\\me\\AppData\\Roaming\\arbor', 'win32')).toBeNull()
  })

  it('refuses any other file, and a path that climbs out of the folder', () => {
    const data = '/home/me/.config/arbor'
    expect(graphPageProblem('/home/me/.config/arbor/graphs/w1/core-abc/graph.json', data, 'linux')).not.toBeNull()
    expect(graphPageProblem('/home/me/.config/arbor/settings.json', data, 'linux')).not.toBeNull()
    expect(graphPageProblem('/home/me/.config/arbor/graphs/../../../x/graph.html', data, 'linux')).not.toBeNull()
    expect(graphPageProblem('/tmp/graph.html', data, 'linux')).not.toBeNull()
    expect(graphPageProblem('graphs/w1/graph.html', data, 'linux')).not.toBeNull()
    expect(graphPageProblem('/home/me/.config/arbor/graphs', data, 'linux')).not.toBeNull()
  })
})

describe('isGraphPageRequest', () => {
  it('lets the page load itself and its drawing library, and nothing else from the network', () => {
    expect(isGraphPageRequest('file:///home/me/.config/arbor/graphs/w1/core/graph.html')).toBe(true)
    expect(isGraphPageRequest('https://unpkg.com/vis-network@9.1.6/standalone/umd/vis-network.min.js')).toBe(true)
    expect(isGraphPageRequest('https://unpkg.com/other-package@1.0.0/index.js')).toBe(false)
    expect(isGraphPageRequest('https://example.com/collect?code=secret')).toBe(false)
    expect(isGraphPageRequest('http://unpkg.com/vis-network@9.1.6/x.js')).toBe(false)
    // Nothing can ride out on the address of the library either.
    expect(isGraphPageRequest('https://unpkg.com/vis-network@9.1.6/x.js?leak=secret')).toBe(false)
  })
})
