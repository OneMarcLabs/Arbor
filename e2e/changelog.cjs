// The version in the status bar opens the bundled changelog, with the installed release highlighted.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')
const { track, failShot } = require('./support.cjs')
const [repo, shots] = process.argv.slice(2)
const version = require(`${ARBOR_APP}/package.json`).version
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
  const dialog = page.getByRole('dialog', { name: "What's new" })

  await step('clicking the version opens the changelog', async () => {
    await page.locator('.status-bar button', { hasText: `Arbor ${version}` }).click()
    await dialog.waitFor()
  })
  await step('the installed release is highlighted and in view', async () => {
    const current = dialog.locator('section.current')
    const title = await current.locator('h3').innerText()
    if (!title.includes(`Arbor ${version}`) || !title.includes('Installed')) throw new Error(title)
    if (!(await current.isVisible())) throw new Error('not visible')
    await page.screenshot({ path: `${shots}/changelog.png` })
  })
  await step('items render code, bold and sections', async () => {
    const text = await dialog.innerText()
    for (const expected of [version.split('-')[0], 'Added', 'Fixed', 'Arbor 0.0.1']) if (!text.includes(expected)) throw new Error(`missing ${expected}`)
    if ((await dialog.locator('li code').count()) === 0 || (await dialog.locator('li strong').count()) === 0) throw new Error('no code or bold')
    const outsideCode = await dialog.evaluate((el) => { const copy = el.cloneNode(true); copy.querySelectorAll('code').forEach((c) => c.remove()); return copy.innerText })
    if (outsideCode.includes('**') || outsideCode.includes('`')) throw new Error('raw markdown visible')
  })
  await step('Escape closes it', async () => {
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
  })
  await step('About has a What\'s new button', async () => {
    await page.getByRole('button', { name: 'About Arbor' }).click()
    await page.getByRole('dialog', { name: 'Arbor' }).getByRole('button', { name: "What's new" }).click()
    await dialog.waitFor()
    if (await page.getByRole('dialog', { name: 'Arbor' }).count()) throw new Error('About still open')
    await dialog.getByRole('button', { name: 'Close' }).click()
    await dialog.waitFor({ state: 'detached' })
  })
  await step('the palette opens it too', async () => {
    await page.keyboard.press('Control+k')
    await page.keyboard.type("what's new")
    await page.keyboard.press('Enter')
    await dialog.waitFor()
    await page.keyboard.press('Escape')
  })
  results.push(`console errors: ${errors.length ? errors.join(' | ') : 'none'}`)
  console.log(results.join('\n'))
  await app.close()
})().catch((e) => { console.log('FAIL', e.message); process.exit(1) })
