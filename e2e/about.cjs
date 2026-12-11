// Middle-click closes a repository tab; the About dialog shows author, licence, version and links.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')
const { track, failShot } = require('./support.cjs')
const [repo, shots] = process.argv.slice(2)
const results = []
const step = async (name, work) => { try { await work(); results.push(`PASS ${name}`) } catch (e) { await failShot(name); results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`) } }
;(async () => {
  const app = await _electron.launch({ args: [ARBOR_APP, `--repo=${repo}`], timeout: 30000 })
  const page = track(await app.firstWindow())
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.setDefaultTimeout(8000)
  await page.waitForSelector('.row')

  await step('left click on a tab keeps it open', async () => {
    await page.locator('.tabs .tab', { hasText: 'repo' }).first().click()
    if ((await page.locator('.tabs div.tab').count()) !== 1) throw new Error('tab missing')
  })
  await step('middle click closes the tab', async () => {
    await page.locator('.tabs div.tab').first().click({ button: 'middle' })
    await page.locator('.tabs div.tab').waitFor({ state: 'detached' })
    await page.locator('.tabs .tab.active', { hasText: 'Workspaces' }).waitFor()
  })
  await step('About button opens the dialog with author, licence and version', async () => {
    await page.getByRole('button', { name: 'About Arbor' }).click()
    const dialog = page.getByRole('dialog', { name: 'Arbor' })
    await dialog.waitFor()
    // The version arrives from the main process a moment after the dialog opens.
    await dialog.locator('.about-version', { hasText: /\d/ }).waitFor()
    const text = await dialog.innerText()
    for (const expected of ['Filipe Marcelino', 'Apache License 2.0', `Version ${require(`${ARBOR_APP}/package.json`).version}`]) if (!text.includes(expected)) throw new Error(`missing "${expected}" in: ${text}`)
    const loaded = await dialog.locator('img.about-icon').evaluate((img) => img.complete && img.naturalWidth > 0)
    if (!loaded) throw new Error('icon not loaded')
    await page.screenshot({ path: `${shots}/about-dark.png` })
  })
  await step('the About links open the project and the support page in the browser', async () => {
    await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (url) => { globalThis.opened.push(url) } })
    const dialog = page.getByRole('dialog', { name: 'Arbor' })
    await dialog.getByRole('link', { name: 'Source code' }).click()
    await dialog.getByRole('link', { name: 'Support Arbor' }).click()
    const urls = await app.evaluate(() => globalThis.opened)
    if (JSON.stringify(urls) !== JSON.stringify(['https://github.com/OneMarcLabs/arbor', 'https://buymeacoffee.com/fmarcelino'])) throw new Error(`opened ${urls}`)
    await dialog.waitFor()
  })
  await step('Escape closes the About dialog', async () => {
    await page.keyboard.press('Escape')
    await page.getByRole('dialog', { name: 'Arbor' }).waitFor({ state: 'detached' })
  })
  await step('the palette opens About too', async () => {
    await page.keyboard.press('Control+k')
    await page.keyboard.type('about')
    await page.keyboard.press('Enter')
    await page.getByRole('dialog', { name: 'Arbor' }).waitFor()
    await page.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('dialog', { name: 'Arbor' }).waitFor({ state: 'detached' })
  })
  await step('About looks right in the light theme', async () => {
    await page.getByRole('button', { name: 'Toggle theme' }).click()
    await page.getByRole('button', { name: 'About Arbor' }).click()
    await page.getByRole('dialog', { name: 'Arbor' }).waitFor()
    await page.screenshot({ path: `${shots}/about-light.png` })
    await page.mouse.click(10, 300)
    await page.getByRole('dialog', { name: 'Arbor' }).waitFor({ state: 'detached' })
  })
  results.push(`console errors: ${errors.length ? errors.join(' | ') : 'none'}`)
  console.log(results.join('\n'))
  await app.close()
})().catch((e) => { console.log('FAIL', e.message); process.exit(1) })
