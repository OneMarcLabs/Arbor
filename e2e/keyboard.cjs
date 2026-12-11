// Verifies tree indentation, whole-row clicks and keyboard navigation in a workspace.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')
const { track, until, failShot } = require('./support.cjs')
const fs = require('fs')
const path = require('path')

const [repos, dataDir, shots] = process.argv.slice(2)
const repo = (name) => path.join(repos, name)
fs.writeFileSync(path.join(dataDir, 'workspaces.json'), JSON.stringify([{ id: 'w1', name: 'Keys', groups: [
  { id: 'g1', name: 'First', repositories: [repo('alpha'), repo('nested/gamma')] },
  { id: 'g2', name: 'Second', repositories: [repo('beta')] }
] }]))

let failures = 0
async function step(name, work) {
  try { await work(); console.log(`PASS ${name}`) } catch (error) { failures++; await failShot(name); console.log(`FAIL ${name}: ${error.message.split('\n')[0]}`) }
}
const expectEqual = (actual, expected, what) => { if (actual !== expected) throw new Error(`${what}: expected ${expected}, got ${actual}`) }

;(async () => {
  const app = await _electron.launch({ args: [ARBOR_APP], timeout: 30000 })
  const page = track(await app.firstWindow())
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.setDefaultTimeout(10000)
  await page.setViewportSize({ width: 1300, height: 700 }).catch(() => {})
  await page.waitForSelector('.repo-row')
  // Every repository of the workspace is listed before the keys are tried.
  await until(async () => (await page.locator('.repo-row').count()) >= 3, 'the repositories to be listed')

  const list = page.locator('.groups')
  const row = (name) => page.locator('.repo-row', { hasText: name })
  const header = (name) => page.locator('.group-header', { hasText: name })
  const selectedCount = async () => Number((await page.locator('.batch-bar label').innerText()).match(/\d+/)[0])
  const focusedText = async () => {
    const id = await list.getAttribute('aria-activedescendant')
    if (!id) return null
    // A group header reads as its name and count; a repository row as its name, above its folder.
    const row = page.locator(`#${id}`)
    const lines = (await row.innerText()).split('\n').map((line) => line.trim()).filter(Boolean)
    return (await row.evaluate((node) => node.classList.contains('group-header'))) ? lines.join(' ') : lines[0]
  }
  const press = async (key) => { await page.keyboard.press(key); await page.waitForTimeout(60) }

  await step('dark theme uses the VS Code-like palette', async () => {
    expectEqual(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(31, 31, 31)', 'body background')
    await page.screenshot({ path: path.join(shots, 'keys-dark.png') })
  })

  await step('child rows are indented inside their group', async () => {
    const groupBox = await header('First').locator('input').boundingBox()
    const groupTitle = await header('First').locator('h3').boundingBox()
    const childBox = await row('alpha').locator('input').boundingBox()
    if (!(childBox.x > groupBox.x + 10)) throw new Error(`child checkbox at ${childBox.x}, group checkbox at ${groupBox.x}`)
    if (Math.abs(childBox.x - groupTitle.x) > 2) throw new Error(`child checkbox at ${childBox.x}, group title at ${groupTitle.x}`)
  })

  await step('clicking anywhere on a row toggles its selection', async () => {
    await row('alpha').locator('.repo-name').click()
    expectEqual(await selectedCount(), 1, 'after first click')
    await row('alpha').locator('.sync').click()
    expectEqual(await selectedCount(), 0, 'after second click')
  })

  await step('the checkbox still toggles once and keeps focus on the list', async () => {
    await row('alpha').locator('input').click()
    expectEqual(await selectedCount(), 1, 'after checkbox click')
    expectEqual(await page.evaluate(() => document.activeElement?.classList.contains('groups')), true, 'list focused')
    expectEqual(await focusedText(), 'alpha', 'focused row')
  })

  await step('Escape clears the selection', async () => {
    await press('Escape')
    expectEqual(await selectedCount(), 0, 'selected')
  })

  await step('arrows move focus and Space selects', async () => {
    await press('ArrowDown')
    expectEqual(await focusedText(), 'gamma', 'focus after down')
    await press(' ')
    expectEqual(await selectedCount(), 1, 'after Space on gamma')
    await press('ArrowDown')
    expectEqual(await focusedText(), 'SECOND 1', 'focus on second group')
    await press(' ')
    expectEqual(await selectedCount(), 2, 'after Space on group')
    await page.screenshot({ path: path.join(shots, 'keys-focus.png') })
  })

  await step('Left and Right collapse, expand and step into a group', async () => {
    await press('ArrowLeft')
    expectEqual(await header('Second').getAttribute('aria-expanded'), 'false', 'collapsed')
    expectEqual(await row('beta').count(), 0, 'beta hidden')
    await press('ArrowRight')
    expectEqual(await header('Second').getAttribute('aria-expanded'), 'true', 'expanded')
    await press('ArrowRight')
    expectEqual(await focusedText(), 'beta', 'focus on first child')
    await press('ArrowLeft')
    expectEqual(await focusedText(), 'SECOND 1', 'focus back on group')
  })

  await step('Home, End and Ctrl+A', async () => {
    await press('Home')
    expectEqual(await focusedText(), 'FIRST 2', 'Home')
    await press('End')
    expectEqual(await focusedText(), 'beta', 'End')
    await press('Control+a')
    expectEqual(await selectedCount(), 3, 'Ctrl+A')
  })

  await step('Enter opens the focused repository', async () => {
    await press('Enter')
    await page.locator('.tab', { hasText: 'beta' }).waitFor()
    await page.locator('.tab', { hasText: 'Workspaces' }).click()
  })

  await step('double click opens a repository without changing the selection', async () => {
    await page.waitForSelector('.repo-row')
    const before = await selectedCount()
    await row('gamma').locator('.repo-name').dblclick()
    await page.locator('.tab', { hasText: 'gamma' }).waitFor()
    await page.locator('.tab', { hasText: 'Workspaces' }).click()
    await page.waitForSelector('.repo-row')
    expectEqual(await selectedCount(), before, 'selection')
  })

  await step('light theme switches the palette and the terminal follows it', async () => {
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light' })
    expectEqual(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)', 'body background')
    await page.screenshot({ path: path.join(shots, 'keys-light.png') })
    await page.locator('.tab', { hasText: 'beta' }).click()
    await page.locator('.tool', { hasText: 'Terminal' }).click()
    await page.waitForSelector('.xterm-viewport')
    const background = () => page.evaluate(() => getComputedStyle(document.querySelector('.xterm-viewport')).backgroundColor)
    await until(async () => (await background()) === 'rgb(248, 248, 248)', 'the light terminal background').catch(async () => expectEqual(await background(), 'rgb(248, 248, 248)', 'terminal background'))
    await page.screenshot({ path: path.join(shots, 'keys-light-repo.png') })
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
    await until(async () => (await background()) !== 'rgb(248, 248, 248)', 'the dark terminal background')
    await page.screenshot({ path: path.join(shots, 'keys-dark-repo.png') })
  })

  console.log(`console errors: ${errors.length ? errors.join(' | ') : 'none'}`)
  await app.close()
  process.exit(failures ? 1 : 0)
})().catch((error) => {
  console.error('crashed:', error.message.slice(0, 300))
  process.exit(1)
})
