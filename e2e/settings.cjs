// Settings: the update channel and the update feed validate, save, clear and survive a restart.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')
const { track, failShot } = require('./support.cjs')
const fs = require('node:fs')
const [repo, dataDir, shots] = process.argv.slice(2)
const results = []
const step = async (name, work) => { try { await work(); results.push(`PASS ${name}`) } catch (e) { await failShot(name); results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`) } }
const stored = () => JSON.parse(fs.readFileSync(`${dataDir}/settings.json`, 'utf8'))[0]
const launch = async () => {
  const app = await _electron.launch({ args: [ARBOR_APP, `--repo=${repo}`], timeout: 30000 })
  const page = track(await app.firstWindow())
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
  // Each section saves on its own; these are the ones of Updates and of Terminal.
  const sectionOf = (target, title) => target.locator('.settings-section', { has: target.locator('.settings-section-head strong', { hasText: title }) })
  const save = sectionOf(page, 'Updates').getByRole('button', { name: 'Save' })

  await step('a development copy explains that it does not update itself', async () => {
    const hint = await page.locator('.setting', { hasText: 'Update channel' }).locator('small').innerText()
    if (!hint.includes('This copy is a release') || !hint.includes('ignores it')) throw new Error(hint)
    if ((await page.locator('.setting', { hasText: 'Update channel' }).locator('select').inputValue()) !== 'latest') throw new Error('channel is not Stable')
  })
  await step('the Develop channel is saved and applied', async () => {
    await page.locator('.setting', { hasText: 'Update channel' }).locator('select').selectOption('develop')
    await save.click()
    await page.locator('text=Saved').waitFor()
    if (stored().updateChannel !== 'develop') throw new Error(JSON.stringify(stored()))
  })
  await step('going back to the channel of this copy follows the installed build again', async () => {
    await page.locator('.setting', { hasText: 'Update channel' }).locator('select').selectOption('latest')
    await save.click()
    await page.locator('text=Saved').waitFor()
    if (stored().updateChannel !== null) throw new Error(JSON.stringify(stored()))
    await page.locator('.setting', { hasText: 'Update channel' }).locator('select').selectOption('develop')
    await save.click()
    await page.locator('text=Saved').waitFor()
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
  await step('the terminal shell and font are saved, and a font that is not a name is refused', async () => {
    const shell = page.getByLabel('Terminal shell', { exact: true })
    if ((await shell.inputValue()) !== '') throw new Error('the shell does not start as the system default')
    if (!(await shell.locator('option').first().innerText()).startsWith('System default')) throw new Error('no default entry')
    await shell.selectOption('__command__')
    await page.getByLabel('Terminal shell command').fill('  /bin/sh -i ')
    await page.getByLabel('Terminal font').fill('Hack; }')
    const saveTerminal = sectionOf(page, 'Terminal').getByRole('button', { name: 'Save' })
    await saveTerminal.click()
    // The refusal shows in the section it belongs to, not in a message over the window.
    await sectionOf(page, 'Terminal').locator('[role=alert]', { hasText: 'terminal font' }).waitFor()
    if (await page.locator('.toast').count()) throw new Error('the failure also showed as a toast')
    await page.getByLabel('Terminal font').fill('"DejaVu Sans Mono", monospace')
    await saveTerminal.click()
    await page.locator('text=Saved').waitFor()
    if (stored().terminalShell !== '/bin/sh -i' || stored().terminalFont !== '"DejaVu Sans Mono", monospace') throw new Error(JSON.stringify(stored()))
  })
  await step('a section saves only its own fields, and closes and opens', async () => {
    // An unfinished edit in Updates is not written when Workspaces is saved.
    await feed.fill('https://unsaved.example.com/')
    await page.locator('.setting', { hasText: 'Repositories processed in parallel' }).locator('input[type=number]').fill('9')
    await sectionOf(page, 'Workspaces').getByRole('button', { name: 'Save' }).click()
    await sectionOf(page, 'Workspaces').locator('text=Saved').waitFor()
    if (stored().batchConcurrency !== 9 || stored().updateFeedUrl !== 'https://mirror.example.com/arbor/') throw new Error(JSON.stringify(stored()))
    await feed.fill('https://mirror.example.com/arbor/')
    const head = sectionOf(page, 'Commits').locator('.settings-section-head')
    if ((await head.getAttribute('aria-expanded')) !== 'true') throw new Error('sections do not start open')
    await head.click()
    await sectionOf(page, 'Commits').locator('.settings-section-body').waitFor({ state: 'detached' })
    if ((await page.locator('.settings-section-body').count()) !== 4) throw new Error('other sections closed too')
    await page.screenshot({ path: `${shots}/settings-sections.png` })
  })
  await step('the feed and the channel survive a restart', async () => {
    await app.close()
    ;({ app, page } = await launch())
    if ((await page.locator('input[type=url]').inputValue()) !== 'https://mirror.example.com/arbor/') throw new Error(await page.locator('input[type=url]').inputValue())
    if ((await page.locator('.setting', { hasText: 'Update channel' }).locator('select').inputValue()) !== 'develop') throw new Error('the channel was not kept')
    // A saved shell that is not in the list comes back as a command.
    // The section closed before the restart is still closed, and the others are open.
    if ((await sectionOf(page, 'Commits').locator('.settings-section-head').getAttribute('aria-expanded')) !== 'false') throw new Error('the closed section opened again')
    await page.getByLabel('Terminal shell command').waitFor()
    if ((await page.getByLabel('Terminal shell command').inputValue()) !== '/bin/sh -i') throw new Error('the shell was not kept')
    if ((await page.getByLabel('Terminal font').inputValue()) !== '"DejaVu Sans Mono", monospace') throw new Error('the font was not kept')
  })
  await step('"Use the built-in feed" clears it', async () => {
    await page.getByRole('button', { name: 'Use the built-in feed' }).click()
    await sectionOf(page, 'Updates').getByRole('button', { name: 'Save' }).click()
    await page.locator('text=Saved').waitFor()
    if (stored().updateFeedUrl !== null) throw new Error(JSON.stringify(stored()))
  })
  results.push(`console errors: ${errors.length ? errors.join(' | ') : 'none'}`)
  console.log(results.join('\n'))
  await app.close()
})().catch((e) => { console.log('FAIL', e.message); process.exit(1) })
