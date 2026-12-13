// Code graphs: the settings find the tool, and a workspace builds, refreshes and rebuilds its graphs
// outside the repositories. A stand-in for graphify is used, so the suite needs nothing installed.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')
const { track, until, failShot } = require('./support.cjs')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const [repos, dataDir, binDir, shots] = process.argv.slice(2)
const results = []
const step = async (name, work) => { try { await work(); results.push(`PASS ${name}`) } catch (e) { await failShot(name); results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`) } }

// Answers --version, and on "update <repository> --no-cluster" writes a graph where it is told to.
const tool = path.join(binDir, 'graphify-stand-in')
// For "affected" it answers with two nodes, or with no match for the name Nothing.
fs.writeFileSync(tool, [
  '#!/bin/sh',
  'if [ "$1" = "--version" ]; then echo "graphify 9.9.9"; exit 0; fi',
  'if [ "$1" = "affected" ]; then',
  '  if [ "$2" = "Nothing" ]; then echo "No unique node match for Nothing"; exit 0; fi',
  '  printf "Affected nodes for %s\\nDepth: 1\\n- .run() [calls] src/app.ts:L12\\n- app.ts [imports] src/app.ts:L1\\n- .stop() [calls] src/worker.ts:L4\\n" "$2"; exit 0',
  'fi',
  'sleep 0.2',
  'echo "{}" > "$GRAPHIFY_OUT/graph.json"',
  ''
].join('\n'), { mode: 0o755 })

;(async () => {
  const app = await _electron.launch({ args: [ARBOR_APP], timeout: 30000 })
  const page = track(await app.firstWindow())
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.setDefaultTimeout(10000)
  await app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }) }, repos)
  const section = page.locator('.settings-section', { has: page.locator('.settings-section-head strong', { hasText: 'Code graphs' }) })
  const dialog = page.locator('.dialog.graphs')
  const counts = (text) => dialog.locator('.graph-counts', { hasText: text })
  const useTool = async (command, status) => {
    await page.getByRole('button', { name: /Settings/ }).click()
    await page.getByLabel('graphify command').fill(command)
    await section.getByRole('button', { name: 'Save' }).click()
    await section.locator('.graph-tool', { hasText: status }).waitFor()
  }
  const openGraphs = async () => {
    await page.locator('.tab', { hasText: 'Workspaces' }).click()
    await page.locator('.toolbar button', { hasText: 'Graphs' }).click()
    await dialog.waitFor()
  }
  const built = () => fs.readdirSync(path.join(dataDir, 'graphs'), { recursive: true }).filter((file) => path.basename(String(file)) === 'graph.json').length

  await step('the settings say when graphify is not there, and how to get it', async () => {
    await page.waitForSelector('.workspaces')
    await useTool('/nowhere/graphify', 'graphify was not found')
    const shown = (await section.locator('.graph-tool').innerText()).replace(/\s+/g, ' ')
    if (!shown.includes('pipx install graphifyy')) throw new Error(`no install instructions: ${shown}`)
    await page.screenshot({ path: path.join(shots, 'graphs-settings.png') })
  })
  await step('without the tool a workspace explains it and builds nothing', async () => {
    await page.locator('.tab', { hasText: 'Workspaces' }).click()
    await page.locator('button.link', { hasText: 'New workspace' }).click()
    await page.fill('.dialog input', 'Platform')
    await page.locator('.dialog button[type="submit"]').click()
    await page.locator('.sidebar li.current', { hasText: 'Platform' }).waitFor()
    await page.locator('button', { hasText: 'Import folder' }).click()
    await page.locator('.dialog button.primary', { hasText: 'Import 4' }).click()
    await page.waitForFunction(() => document.querySelectorAll('.repo-row').length === 4)
    await openGraphs()
    await dialog.locator('.graph-missing', { hasText: 'graphify was not found' }).waitFor()
    await counts('4 missing of 4').waitFor()
    if (!(await dialog.locator('button.primary').isDisabled())) throw new Error('build should be disabled')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
  })
  await step('with the tool found, the missing graphs are built outside the repositories', async () => {
    await useTool(tool, 'graphify 9.9.9 is installed')
    await openGraphs()
    await dialog.locator('button.primary', { hasText: 'Build 4 graphs' }).click()
    await counts('4 current of 4').waitFor({ timeout: 30000 })
    await dialog.locator('.graph-outcome', { hasText: '4 built.' }).waitFor()
    await dialog.locator('button.primary', { hasText: 'Up to date' }).waitFor()
    if (built() !== 4) throw new Error(`${built()} graphs in the data folder`)
    for (const name of fs.readdirSync(repos)) if (fs.existsSync(path.join(repos, name, 'graphify-out')) || fs.existsSync(path.join(repos, name, 'graph.json'))) throw new Error(`something was written into ${name}`)
    await page.screenshot({ path: path.join(shots, 'graphs-built.png') })
    await page.keyboard.press('Escape')
  })
  await step('a repository that moves to another commit has a stale graph, which is built again', async () => {
    execFileSync('git', ['-C', path.join(repos, 'core'), 'commit', '-q', '--allow-empty', '-m', 'Move on'])
    await openGraphs()
    await counts('3 current, 1 stale of 4').waitFor()
    await dialog.locator('button.primary', { hasText: 'Build 1 graph' }).click()
    await counts('4 current of 4').waitFor({ timeout: 30000 })
    await dialog.locator('.graph-outcome', { hasText: '1 built.' }).waitFor()
  })
  await step('clear and rebuild asks first and builds every graph again', async () => {
    await dialog.locator('button', { hasText: 'Clear and rebuild' }).click()
    await page.locator('.dialog button.danger', { hasText: 'Clear and rebuild' }).click()
    await dialog.locator('.graph-outcome', { hasText: '4 built.' }).waitFor({ timeout: 30000 })
    await until(() => built() === 4, 'four graphs after the rebuild')
  })
  await step('the list marks the repositories that have a graph, and their menu opens and rebuilds it', async () => {
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    const row = (name) => page.locator('.repo-row', { has: page.locator('.repo-name', { hasText: new RegExp(`^${name}$`) }) })
    await until(async () => (await page.locator('.graph-mark').count()) === 4, 'a mark on each of the four repositories')
    // The import left its repositories selected; a menu for one repository needs none selected.
    await page.locator('.batch-bar input[type="checkbox"]').uncheck()
    execFileSync('git', ['-C', path.join(repos, 'ui'), 'commit', '-q', '--allow-empty', '-m', 'Move on'])
    await page.locator('.toolbar button', { hasText: 'Refresh' }).click()
    // The states are read again when the workspace is shown: go away and come back.
    await page.getByRole('button', { name: /Settings/ }).click()
    await page.locator('.tab', { hasText: 'Workspaces' }).click()
    await page.locator('.toolbar button', { hasText: 'Graphs' }).click()
    await counts('3 current, 1 stale of 4').waitFor()
    await page.keyboard.press('Escape')
    await row('ui').click({ button: 'right' })
    const labels = await page.locator('ul.menu li[role=menuitem]').allInnerTexts()
    if (!labels.includes('View code graph') || !labels.includes('Rebuild code graph')) throw new Error(JSON.stringify(labels))
    await page.locator('ul.menu li[role=menuitem]', { hasText: 'Rebuild code graph' }).click()
    await until(async () => (await row('ui').locator('.graph-mark.current').count()) === 1, 'the graph of ui to be current again')
    // The stand-in writes no page, so opening says why instead of showing a window.
    await row('core').click({ button: 'right' })
    await page.locator('ul.menu li[role=menuitem]', { hasText: 'View code graph' }).click()
    await page.locator('.toast.error', { hasText: 'without writing the page' }).waitFor()
    if ((await app.windows()).length !== 1) throw new Error('a window opened without a page to show')
  })
  await step('what a change affects: inside the repository from the graph, and the repositories that use it', async () => {
    const row = (name) => page.locator('.repo-row', { has: page.locator('.repo-name', { hasText: new RegExp(`^${name}$`) }) })
    const impact = page.locator('.dialog.impact')
    await page.locator('.toast.error button').first().click().catch(() => {})
    await row('core').click({ button: 'right' })
    await page.locator('ul.menu li[role=menuitem]', { hasText: 'What a change affects...' }).click()
    await impact.locator('.impact-repositories li', { hasText: 'api' }).waitFor()
    await impact.getByLabel('Type, function or file').fill('Nothing')
    await impact.getByRole('button', { name: 'Look' }).click()
    await impact.locator('[role=status]', { hasText: 'no single type, function or file called Nothing' }).waitFor()
    await impact.getByLabel('Type, function or file').fill('OrderService')
    await page.keyboard.press('Enter')
    await impact.locator('.impact-inside h3', { hasText: '3' }).waitFor()
    const files = await impact.locator('.impact-files > li > strong').allInnerTexts()
    // The file with two dependants comes before the one with one.
    if (JSON.stringify(files) !== JSON.stringify(['src/app.ts', 'src/worker.ts'])) throw new Error(JSON.stringify(files))
    if (!(await impact.locator('.impact-repositories li').first().innerText()).includes('Core.Domain')) throw new Error('the package of the link is missing')
    await page.screenshot({ path: path.join(shots, 'graphs-impact.png') })
    await impact.locator('button.primary', { hasText: 'Select with these (2)' }).click()
    await impact.waitFor({ state: 'detached' })
    await page.locator('.batch-bar', { hasText: '2 selected' }).waitFor()
  })
  await step('with the setting on, imported repositories get their graph at once', async () => {
    await page.getByRole('button', { name: /Settings/ }).click()
    await section.locator('.setting-check', { hasText: 'Build graphs when importing' }).locator('input').check()
    await section.getByRole('button', { name: 'Save' }).click()
    await section.locator('text=Saved').waitFor()
    execFileSync('git', ['init', '-q', '--initial-branch=main', path.join(repos, 'extra')])
    execFileSync('git', ['-C', path.join(repos, 'extra'), '-c', 'user.name=E2E', '-c', 'user.email=e2e@example.test', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'Start extra'])
    await page.locator('.tab', { hasText: 'Workspaces' }).click()
    await page.locator('button', { hasText: 'Import folder' }).click()
    await page.locator('.dialog button.primary', { hasText: 'Import 1' }).click()
    const extra = page.locator('.repo-row', { has: page.locator('.repo-name', { hasText: /^extra$/ }) })
    await extra.locator('.graph-mark.current').waitFor({ timeout: 30000 })
    await page.locator('.toast', { hasText: '1 code graph built.' }).last().waitFor()
  })
  await step('with the setting on, a graph is built again after an action on a repository that moved', async () => {
    const git = (...args) => execFileSync('git', ['-C', path.join(repos, 'extra'), '-c', 'user.name=E2E', '-c', 'user.email=e2e@example.test', '-c', 'commit.gpgsign=false', ...args]).toString().trim()
    const recorded = () => fs.readdirSync(path.join(dataDir, 'graphs'), { recursive: true }).filter((file) => path.basename(String(file)) === 'arbor-graph.json').map((file) => fs.readFileSync(path.join(dataDir, 'graphs', String(file)), 'utf8')).join('\n')
    const extra = page.locator('.repo-row', { has: page.locator('.repo-name', { hasText: /^extra$/ }) })
    const runBatch = async (branch) => {
      await page.locator('.batch-bar input[type="checkbox"]').uncheck()
      await extra.locator('input[type="checkbox"]').check()
      await page.locator('.batch-bar button', { hasText: 'New branch' }).click()
      await page.fill('.dialog input', branch)
      await page.locator('.dialog button[type="submit"]').click()
      await page.locator('.batch-dialog button.primary', { hasText: 'Run on' }).click()
      await page.locator('.toast.info', { hasText: 'New branch: 1 succeeded' }).last().waitFor()
    }
    // Off: the action leaves the graph as it was, stale.
    git('commit', '-q', '--allow-empty', '-m', 'Move extra')
    await runBatch('e2e/one')
    await new Promise((resolve) => setTimeout(resolve, 1500))
    if (recorded().includes(git('rev-parse', 'HEAD'))) throw new Error('the graph was rebuilt with the setting off')
    await page.getByRole('button', { name: /Settings/ }).click()
    await section.locator('.setting-check', { hasText: 'Rebuild graphs after Git actions' }).locator('input').check()
    await section.getByRole('button', { name: 'Save' }).click()
    await section.locator('text=Saved').waitFor()
    await page.locator('.tab', { hasText: 'Workspaces' }).click()
    await runBatch('e2e/two')
    await until(async () => recorded().includes(git('rev-parse', 'HEAD')), 'the graph of extra to be built for the new commit')
    await extra.locator('.graph-mark.current').waitFor()
  })
  results.push(`console errors: ${errors.length ? errors.join(' | ') : 'none'}`)
  console.log(results.join('\n'))
  await app.close()
})().catch((e) => { console.log('FAIL', e.message); process.exit(1) })
