// Workspace rows show the folder of each repository and open it in the file manager.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')
const { track, until, failShot } = require('./support.cjs')
const fs = require('node:fs')
const path = require('node:path')
const [repos, dataDir, shots] = process.argv.slice(2)
const alpha = path.join(repos, 'alpha'), gamma = path.join(repos, 'nested', 'gamma')
fs.writeFileSync(path.join(dataDir, 'workspaces.json'), JSON.stringify([{ id: 'w1', name: 'Platform', groups: [{ id: 'g0', name: 'Core', repositories: [alpha, gamma] }], rulesFile: null }]))
const results = []
const step = async (name, work) => { try { await work(); results.push(`PASS ${name}`) } catch (e) { await failShot(name); results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`) } }
;(async () => {
  const app = await _electron.launch({ args: [ARBOR_APP], timeout: 30000 })
  const page = track(await app.firstWindow())
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.setDefaultTimeout(8000)
  // Record instead of opening real file manager windows on the desktop.
  await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openPath = async (p) => { globalThis.opened.push(p); return '' } })
  const opened = () => app.evaluate(() => globalThis.opened.splice(0))
  // The window manager decides the real window size, so the layout checks give the app a known width instead.
  const resize = (width) => page.evaluate((w) => { document.getElementById('root').style.width = `${w}px` }, width)
  await resize(1300)
  const row = (name) => page.locator('.repo-row', { has: page.locator('.repo-name', { hasText: new RegExp(`^${name}$`) }) })
  await row('gamma').waitFor()

  await step('each row shows the folder of the repository, muted, under its name', async () => {
    const text = await row('gamma').locator('.repo-path').innerText()
    if (text !== path.dirname(gamma)) throw new Error(text)
    const color = await row('gamma').locator('.repo-path').evaluate((el) => getComputedStyle(el).color)
    if (!color) throw new Error('no color')
    const nameBox = await row('gamma').locator('.repo-name').boundingBox(), pathBox = await row('gamma').locator('.repo-path').boundingBox()
    if (pathBox.y <= nameBox.y) throw new Error('path is not below the name')
    await page.screenshot({ path: `${shots}/folder-rows.png` })
  })
  await step('a long path is cut at the end, with the full path in the tooltip', async () => {
    const cut = await row('gamma').locator('.repo-path').evaluate((el) => { el.parentElement.style.width = '120px'; const r = { scroll: el.scrollWidth, client: el.clientWidth, dir: getComputedStyle(el).direction, overflow: getComputedStyle(el).textOverflow }; el.parentElement.style.width = ''; return r })
    if (cut.scroll <= cut.client || cut.dir !== 'ltr' || cut.overflow !== 'ellipsis') throw new Error(JSON.stringify(cut))
    if ((await row('gamma').locator('.repo-title').getAttribute('title')) !== gamma) throw new Error('no full path in the tooltip')
  })
  await step('branch, sync, changes and actions line up on the right of every row', async () => {
    const rights = await page.locator('.repo-row').evaluateAll((rows) => rows.map((r) => [r.querySelector('.branch-chip').getBoundingClientRect().left, r.querySelector('.sync').getBoundingClientRect().left, r.querySelector('.row-actions').getBoundingClientRect().right]))
    const [first, second] = rights
    if (first.some((value, i) => Math.abs(value - second[i]) > 0.5)) throw new Error(JSON.stringify(rights))
    const rowRight = (await row('alpha').boundingBox()).x + (await row('alpha').boundingBox()).width
    if (rowRight - first[2] > 16) throw new Error(`actions end ${first[2]}, row ends ${rowRight}`)
    const titleWidth = (await row('alpha').locator('.repo-title').boundingBox()).width
    if (titleWidth < 300) throw new Error(`name column only ${titleWidth}px wide`)
  })
  await step('in a narrow window the name keeps its room and nothing scrolls sideways', async () => {
    await resize(840)
    const titleWidth = (await row('alpha').locator('.repo-title').boundingBox()).width
    if (titleWidth < 120) throw new Error(`name column only ${titleWidth}px wide`)
    const overflow = await row('alpha').evaluate((el) => el.scrollWidth - el.clientWidth)
    await page.screenshot({ path: `${shots}/folder-narrow.png` })
    await resize(1300)
    if (overflow > 1) throw new Error(`row overflows by ${overflow}px`)
  })
  await step('the row button opens the folder in the file manager', async () => {
    await row('alpha').hover()
    await row('alpha').getByRole('button', { name: /Open in file manager/ }).click()
    const paths = await opened()
    if (JSON.stringify(paths) !== JSON.stringify([alpha])) throw new Error(JSON.stringify(paths))
  })
  await step('the context menu and the palette open it too', async () => {
    await row('gamma').click({ button: 'right' })
    await page.locator('ul.menu li[role=menuitem]', { hasText: /^Open in file manager$/ }).click()
    await row('gamma').dblclick()
    await page.waitForSelector('.row')
    await page.keyboard.press('Control+k')
    await page.keyboard.type('file manager')
    await page.keyboard.press('Enter')
    const paths = []
    await until(async () => paths.push(...(await opened())) >= 2, 'the folder to open twice').catch(() => {})
    if (JSON.stringify(paths) !== JSON.stringify([gamma, gamma])) throw new Error(JSON.stringify(paths))
  })
  await step('missing folders and files are refused', async () => {
    const outcome = await page.evaluate(async ([missing, file]) => {
      const tries = []
      for (const target of [missing, file, 'relative/path']) tries.push(await window.arbor.showFolder(target).then(() => 'opened', (e) => String(e.message)))
      return tries
    }, [path.join(repos, 'missing'), path.join(alpha, 'f.txt')])
    if (!outcome.every((o) => o.includes('Folder not found'))) throw new Error(JSON.stringify(outcome))
    if ((await opened()).length) throw new Error('something was opened')
  })
  results.push(`console errors: ${errors.length ? errors.join(' | ') : 'none'}`)
  console.log(results.join('\n'))
  await app.close()
})().catch((e) => { console.log('FAIL', e.message); process.exit(1) })
