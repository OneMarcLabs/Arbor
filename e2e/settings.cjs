// Settings: the update feed field validates, saves, clears and survives a restart.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')
const fs = require('node:fs')
const [repo, dataDir, shots] = process.argv.slice(2)
const results = []
const step = async (name, work) => { try { await work(); results.push(`PASS ${name}`) } catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`) } }
const stored = () => JSON.parse(fs.readFileSync(`${dataDir}/settings.json`, 'utf8'))[0]
const launch = async () => {
  const app = await _electron.launch({ args: [ARBOR_APP, `--repo=${repo}`], timeout: 30000 })
  const page = await app.firstWindow()
  page.setDefaultTimeout(8000)
  await page.waitForSelector('.row')
  await page.getByRole('button', { name: /Settings/ }).click()
  await page.locator('input[type=url]').waitFor()
  return { app, page }
}
;(async () => {
  let { app, page } = await launch()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  const feed = page.locator('input[type=url]')
  const save = page.getByRole('button', { name: 'Save' })

  await step('a development copy explains that it does not update itself', async () => {
    const hint = await page.locator('.setting small').nth(1).innerText()
    if (!hint.includes('channel "latest"') || !hint.includes('ignores it')) throw new Error(hint)
  })
  await step('an invalid address disables Save and explains why', async () => {
    await feed.fill('ftp://mirror.example.com/')
    if (await save.isEnabled()) throw new Error('Save enabled')
    if (!(await page.locator('.danger-text', { hasText: 'http or https' }).count())) throw new Error('no message')
    await feed.fill('https://user:pw@mirror.example.com/')
    if (!(await page.locator('.danger-text', { hasText: 'credentials' }).count())) throw new Error('no credentials message')
  })
  await step('a valid address is saved with a trailing slash', async () => {
    await feed.fill('https://mirror.example.com/arbor')
    await save.click()
    await page.locator('text=Saved').waitFor()
    if (stored().updateFeedUrl !== 'https://mirror.example.com/arbor/') throw new Error(JSON.stringify(stored()))
    await page.screenshot({ path: `${shots}/settings-feed.png` })
  })
  await step('the feed survives a restart', async () => {
    await app.close()
    ;({ app, page } = await launch())
    if ((await page.locator('input[type=url]').inputValue()) !== 'https://mirror.example.com/arbor/') throw new Error(await page.locator('input[type=url]').inputValue())
  })
  await step('"Use the built-in feed" clears it', async () => {
    await page.getByRole('button', { name: 'Use the built-in feed' }).click()
    await page.getByRole('button', { name: 'Save' }).click()
    await page.locator('text=Saved').waitFor()
    if (stored().updateFeedUrl !== null) throw new Error(JSON.stringify(stored()))
  })
  results.push(`console errors: ${errors.length ? errors.join(' | ') : 'none'}`)
  console.log(results.join('\n'))
  await app.close()
})().catch((e) => { console.log('FAIL', e.message); process.exit(1) })
