// Drives workspaces, batch actions, the editor launcher and accounts in the built app.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')
const { track, until, failShot } = require('./support.cjs')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const [root, shots, codeLog, credentials, dataDir] = process.argv.slice(2)
const repos = path.join(root, 'repos')
const git = (repo, ...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
const results = []
const TOKEN = 'glpat-e2e-secret-value'

async function step(name, work) {
  try {
    await work()
    results.push(`PASS ${name}`)
  } catch (error) {
    await failShot(name)
    results.push(`FAIL ${name}: ${error.message.split('\n').slice(0, 3).join(' ')}`)
  }
}

const server = http.createServer((request, response) => {
  const ok = request.url === '/api/v4/user' && request.headers['private-token'] === TOKEN
  response.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' })
  response.end(ok ? '{"username":"e2e-user"}' : '{"message":"401 Unauthorized"}')
})

;(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const serverUrl = `http://127.0.0.1:${server.address().port}`
  const app = await _electron.launch({ args: [ARBOR_APP], timeout: 30000 })
  const page = track(await app.firstWindow())
  const consoleErrors = []
  page.on('console', (message) => message.type() === 'error' && consoleErrors.push(message.text()))
  page.on('pageerror', (error) => consoleErrors.push(String(error)))
  page.setDefaultTimeout(10000)
  await page.setViewportSize({ width: 1400, height: 820 }).catch(() => {})
  const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) })
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
  }, repos)

  const batch = async (label, branch) => {
    await page.locator('.batch-bar button', { hasText: label }).click()
    if (branch) {
      await page.fill('.dialog input', branch)
      await page.locator('.dialog button[type="submit"]').click()
    }
    await page.waitForSelector('.batch-list')
  }
  // A batch with nothing to read closes itself and leaves a toast with the summary.
  const runClean = async (summary) => {
    await page.locator('.batch-dialog button.primary', { hasText: 'Run on' }).click()
    await page.locator('.batch-dialog').waitFor({ state: 'detached' })
    await page.locator('.toast.info', { hasText: summary }).last().waitFor()
  }
  const state = (name) => page.locator('.batch-row', { hasText: name }).locator('.batch-state').innerText()
  const closeDialog = () => page.locator('.batch-dialog button.primary', { hasText: 'Close' }).click()

  await step('dark theme is the default', async () => {
    await page.waitForSelector('.workspaces')
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    if (background !== 'rgb(31, 31, 31)') throw new Error(background)
  })

  await step('creates a workspace', async () => {
    await page.locator('button.link', { hasText: 'New workspace' }).click()
    await page.fill('.dialog input', 'Team')
    await page.locator('.dialog button[type="submit"]').click()
    await page.locator('.sidebar li.current', { hasText: 'Team' }).waitFor()
  })

  await step('imports repositories found recursively', async () => {
    await page.locator('button', { hasText: 'Import folder' }).click()
    await page.waitForSelector('.check-list')
    const found = await page.locator('.check-list li').count()
    if (found !== 3) throw new Error(`found ${found}`)
    const toggle = page.locator('.check-all input')
    if (!(await toggle.isChecked())) throw new Error('should start fully selected')
    await toggle.uncheck()
    if ((await page.locator('.check-list input:checked').count()) !== 0) throw new Error('uncheck all failed')
    if (!(await page.locator('.dialog button.primary', { hasText: 'Import 0' }).isDisabled())) throw new Error('import should be disabled')
    await page.locator('.check-list input').first().check()
    if (!(await toggle.evaluate((node) => node.indeterminate))) throw new Error('should be indeterminate')
    await page.locator('.check-all', { hasText: '1 of 3' }).waitFor()
    await toggle.click()
    if ((await page.locator('.check-list input:checked').count()) !== 3) throw new Error('select all failed')
    await shot('16-import')
    await page.locator('.dialog button.primary', { hasText: 'Import 3' }).click()
    await page.waitForFunction(() => document.querySelectorAll('.repo-row').length === 3)
  })

  await step('importing the same folder again offers nothing that is already in the workspace', async () => {
    await page.locator('button', { hasText: 'Import folder' }).click()
    await page.locator('.dialog p.muted', { hasText: '0 found' }).waitFor()
    await page.locator('.dialog p.muted', { hasText: '3 more already in this workspace' }).waitFor()
    if ((await page.locator('.check-list li').count()) !== 0) throw new Error('repositories offered again')
    if (!(await page.locator('.dialog button.primary', { hasText: 'Import 0' }).isDisabled())) throw new Error('import should be disabled')
    await page.locator('.dialog button', { hasText: 'Cancel' }).click()
    await page.locator('.dialog').waitFor({ state: 'detached' })
  })

  await step('overview shows branch and sync state per repository', async () => {
    const row = (name) => page.locator('.repo-row', { hasText: name })
    await row('alpha').locator('.behind', { hasText: '↓1' }).waitFor()
    await row('gamma').locator('.ahead', { hasText: '↑1' }).waitFor()
    await row('beta').locator('.badge.unstaged').waitFor()
    if ((await row('alpha').locator('.branch-chip').innerText()) !== 'main') throw new Error('branch chip')
    await shot('10-workspace')
  })

  await step('batch preview marks unsafe repositories as skipped', async () => {
    await page.locator('.batch-bar input[type="checkbox"]').check()
    await batch('Pull')
    await shot('11-preview')
    if ((await state('alpha')) !== 'will run') throw new Error(await state('alpha'))
    if ((await state('beta')) !== 'skipped') throw new Error(await state('beta'))
  })

  await step('batch pull updates only safe repositories and closes itself', async () => {
    await runClean(/^Pull: \d+ succeeded, 0 failed, 1 skipped\.$/)
    await shot('12-result')
    if (!fs.existsSync(path.join(repos, 'alpha/g.txt'))) throw new Error('alpha not pulled')
    await page.locator('.repo-row', { hasText: 'alpha' }).locator('.zero', { hasText: '↓0' }).waitFor()
  })

  await step('batch push only sends repositories that are ahead', async () => {
    await batch('Push')
    if ((await state('alpha')) !== 'skipped') throw new Error(await state('alpha'))
    await runClean(/^Push: 1 succeeded, 0 failed, 2 skipped\.$/)
    const head = git(path.join(repos, 'nested/gamma'), 'rev-parse', 'HEAD')
    const remote = execFileSync('git', ['--git-dir', path.join(root, 'remotes/gamma.git'), 'rev-parse', 'main'], { encoding: 'utf8' }).trim()
    if (head !== remote) throw new Error('remote not updated')
  })

  await step('batch new branch applies everywhere', async () => {
    await batch('New branch', 'e2e/batch')
    await runClean(/^New branch: 3 succeeded, 0 failed, 0 skipped\.$/)
    await page.waitForFunction(() => [...document.querySelectorAll('.branch-chip')].every((chip) => chip.textContent === 'e2e/batch'))
  })

  await step('groups organise repositories', async () => {
    await page.locator('.workspace-main .toolbar button', { hasText: 'Group' }).click()
    await page.fill('.dialog input', 'Platform')
    await page.locator('.dialog button[type="submit"]').click()
    await page.locator('.group-header h3', { hasText: 'Platform' }).waitFor()
    // An earlier step selected every repository; the menu would then act on all of them.
    await page.locator('.batch-bar input[type="checkbox"]').uncheck()
    await page.locator('.repo-row', { hasText: 'beta' }).click({ button: 'right' })
    await page.locator('.menu li', { hasText: 'Move to group' }).hover()
    await page.locator('.menu li', { hasText: /^Platform$/ }).click()
    await page.waitForFunction(() => document.querySelector('.group-header h3 + *') !== undefined)
    await page.locator('.group-header h3', { hasText: /General\s*2/ }).waitFor()
    await page.locator('.group-header h3', { hasText: /Platform\s*1/ }).waitFor()
    await page.locator('.batch-bar input[type="checkbox"]').check()
  })

  await step('a failed batch stays open and shows the complete error first', async () => {
    const longPath = `/nonexistent/${'very-long-directory-name/'.repeat(8)}repo.git`
    git(path.join(repos, 'beta'), 'remote', 'set-url', 'origin', longPath)
    await batch('Fetch')
    await page.locator('.batch-dialog button.primary', { hasText: 'Run on' }).click()
    await page.locator('.batch-dialog button.primary', { hasText: 'Close' }).waitFor()
    const detail = await page.locator('.batch-detail pre').innerText()
    if (!detail.includes(longPath)) throw new Error(`detail: ${detail.slice(0, 200)}`)
    const first = await page.locator('.batch-row').first().locator('.batch-repo').innerText()
    if (first !== 'beta') throw new Error(`first row ${first}`)
    const clipped = await page.locator('.batch-detail pre').evaluate((node) => node.scrollWidth > node.clientWidth + 1)
    if (clipped) throw new Error('error is clipped')
    await shot('15-batch-error')
    await closeDialog()
  })

  await step('VS Code opens from the overview', async () => {
    await page.locator('.repo-row', { hasText: 'alpha' }).locator('button[title="Open in VS Code"]').click()
    await page.waitForFunction(() => true)
    await until(() => fs.existsSync(codeLog), 'VS Code to be asked to open the folder')
    if (fs.readFileSync(codeLog, 'utf8').trim() !== path.join(repos, 'alpha')) throw new Error('wrong path')
  })

  await step('opens a repository in a tab, with VS Code in the toolbar', async () => {
    fs.rmSync(codeLog)
    await page.locator('.repo-row', { hasText: 'alpha' }).locator('button[title="Open repository"]').click()
    await page.waitForSelector('.row')
    await page.locator('.tab.active', { hasText: 'alpha' }).waitFor()
    await page.locator('.tool', { hasText: 'VS Code' }).click()
    await until(() => fs.existsSync(codeLog), 'VS Code to be asked to open the folder')
    if (fs.readFileSync(codeLog, 'utf8').trim() !== path.join(repos, 'alpha')) throw new Error('wrong path')
    await shot('13-repository')
  })

  await step('GitLab button opens the web address without credentials', async () => {
    git(path.join(repos, 'alpha'), 'remote', 'set-url', 'origin', 'https://user:secret@gitlab.example.test/group/alpha.git')
    await app.evaluate(({ shell }) => {
      globalThis.__opened = []
      shell.openExternal = async (url) => globalThis.__opened.push(url)
    })
    await page.locator('.tool', { hasText: 'GitLab' }).click()
    await page.waitForFunction(() => true)
    await until(() => app.evaluate(() => globalThis.__opened.length > 0), 'the web address to open').catch(() => {})
    const opened = await app.evaluate(() => globalThis.__opened[0])
    if (opened !== 'https://gitlab.example.test/group/alpha') throw new Error(`opened ${opened}`)
  })

  await step('status bar shows the version and branch', async () => {
    const text = await page.locator('.status-bar').innerText()
    if (!text.includes(`Arbor ${require(`${ARBOR_APP}/package.json`).version}`) || !text.includes('e2e/batch')) throw new Error(text)
    await shot('20-statusbar')
  })

  await step('command palette finds and opens with Ctrl+K and double Shift', async () => {
    await page.keyboard.press('Control+k')
    await page.fill('.palette input', 'settngs')
    await shot('21-palette')
    await page.locator('.palette li.active', { hasText: 'Settings' }).waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.palette').waitFor({ state: 'detached' })
    await page.keyboard.press('Shift')
    await page.keyboard.press('Shift')
    await page.locator('.palette').waitFor()
    await page.fill('.palette input', 'gamma')
    await page.keyboard.press('Enter')
    await page.locator('.tab.active', { hasText: 'gamma' }).waitFor()
    await page.locator('.tab', { hasText: 'Workspaces' }).click()
    await page.waitForSelector('.repo-row')
  })

  await step('filters narrow the list and clear the selection', async () => {
    await page.locator('.batch-bar input[type="checkbox"]').check()
    await page.locator('.batch-bar label', { hasText: '3 selected' }).waitFor()
    await page.locator('.filter-chip', { hasText: 'Changes' }).click()
    await page.locator('.batch-bar label', { hasText: '0 selected' }).waitFor()
    await page.waitForFunction(() => document.querySelectorAll('.repo-row').length === 1)
    await page.locator('.repo-row', { hasText: 'beta' }).waitFor()
    await shot('22-filter')
    await page.locator('.batch-bar input[type="checkbox"]').check()
    await page.locator('.batch-bar label', { hasText: '1 selected' }).waitFor()
    await page.locator('.filter-chip', { hasText: 'All' }).click()
    await page.fill('.repo-search', 'gam')
    await page.waitForFunction(() => document.querySelectorAll('.repo-row').length === 1)
    await page.fill('.repo-search', '')
    await page.waitForFunction(() => document.querySelectorAll('.repo-row').length === 3)
  })

  await step('groups collapse', async () => {
    await page.locator('.group-toggle').first().click()
    await page.waitForFunction(() => document.querySelectorAll('.repo-row').length === 1)
    await page.locator('.group-toggle').first().click()
    await page.waitForFunction(() => document.querySelectorAll('.repo-row').length === 3)
  })

  await step('one button collapses and expands every group', async () => {
    await page.locator('button.collapse-all', { hasText: 'Collapse all' }).click()
    await page.waitForFunction(() => document.querySelectorAll('.repo-row').length === 0)
    if ((await page.locator('.group-toggle.open').count()) !== 0) throw new Error('a group stayed open')
    // One group opened by hand: there is something to collapse again.
    await page.locator('.group-toggle').first().click()
    await page.locator('button.collapse-all', { hasText: 'Collapse all' }).waitFor()
    await page.locator('button.collapse-all').click()
    await page.locator('button.collapse-all', { hasText: 'Expand all' }).click()
    await page.waitForFunction(() => document.querySelectorAll('.repo-row').length === 3)
    await shot('17-collapse-all')
  })

  await step('splitter resizes and the size persists', async () => {
    const before = (await page.locator('.workspaces > .sidebar').boundingBox()).width
    const handle = await page.locator('.workspaces > .splitter').boundingBox()
    await page.mouse.move(handle.x + 2, handle.y + 200)
    await page.mouse.down()
    await page.mouse.move(handle.x + 92, handle.y + 200, { steps: 4 })
    await page.mouse.up()
    const after = (await page.locator('.workspaces > .sidebar').boundingBox()).width
    if (Math.abs(after - before - 90) > 2) throw new Error(`${before} to ${after}`)
    const stored = await page.evaluate(() => localStorage.getItem('arbor-workspaces-width'))
    if (Number(stored) !== Math.round(after)) throw new Error(`stored ${stored}`)
  })

  await step('Escape cancels a batch preview without running it', async () => {
    await page.locator('.filter-chip', { hasText: 'All' }).click()
    await page.locator('.batch-bar input[type="checkbox"]').check()
    await batch('Pull')
    await page.locator('.batch-dialog[aria-modal="true"]').waitFor()
    await shot('23-batch-preview')
    await page.keyboard.press('Escape')
    await page.locator('.batch-dialog').waitFor({ state: 'detached' })
    if (await page.locator('.status-bar .status-activity').count()) throw new Error('a batch is running')
  })

  await step('a running batch goes to the background and the status bar brings it back', async () => {
    // A remote that answers after a few seconds keeps the batch running long enough to watch it.
    execFileSync('git', ['config', '--global', 'protocol.ext.allow', 'always'])
    const remote = path.join(root, 'remotes/alpha.git')
    git(path.join(repos, 'alpha'), 'remote', 'set-url', 'origin', `ext::sh -c sleep% 4;% %S% ${remote}`)
    await batch('Fetch')
    await page.locator('.batch-dialog button.primary', { hasText: 'Run on' }).click()
    await page.locator('.batch-dialog button', { hasText: 'Stop' }).waitFor()
    await page.locator('.batch-dialog button.primary', { hasText: 'Run in background' }).click()
    await page.locator('.batch-dialog').waitFor({ state: 'detached' })
    const indicator = page.locator('.status-bar button.status-activity', { hasText: /Fetch \d+ of \d+/ })
    await indicator.waitFor().catch(async (error) => { throw new Error(`${error.message.split('\n')[0]} | status bar: ${await page.locator('.status-bar').innerText()}`) })
    await page.locator('.tab', { hasText: 'Accounts' }).click()
    await page.locator('.tab', { hasText: 'Workspaces' }).click()
    await shot('24-batch-background')
    await indicator.click()
    await page.locator('.batch-dialog button', { hasText: 'Stop' }).waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.batch-dialog').waitFor({ state: 'detached' })
    // beta still fails, so the finished batch comes back on its own with the failure first.
    await page.locator('.batch-dialog button.primary', { hasText: 'Close' }).waitFor({ timeout: 20000 })
    if ((await page.locator('.batch-row').first().locator('.batch-repo').innerText()) !== 'beta') throw new Error('failure is not first')
    if (await indicator.count()) throw new Error('indicator still shown')
    await closeDialog()
    git(path.join(repos, 'alpha'), 'remote', 'set-url', 'origin', remote)
  })

  await step('later imports go to their own group and are shown selected', async () => {
    const add = (name) => {
      fs.mkdirSync(path.join(repos, name))
      execFileSync('git', ['init', '-q', '--initial-branch=main', path.join(repos, name)])
    }
    const recent = page.locator('.group-header', { hasText: 'Recently imported' })
    add('delta')
    await page.locator('.batch-bar input[type="checkbox"]').uncheck()
    await page.locator('.filter-chip', { hasText: 'Changes' }).click()
    await page.locator('button', { hasText: 'Import folder' }).click()
    await page.locator('.dialog p.muted', { hasText: '1 found' }).waitFor()
    const group = page.locator('.dialog select')
    if ((await group.locator('option:checked').innerText()) !== 'Recently imported (new group)') throw new Error(await group.locator('option:checked').innerText())
    await page.locator('.dialog button.primary', { hasText: 'Import 1' }).click()
    await recent.waitFor()
    // The filter that would hide the new repository is gone, and the import is what is selected.
    await page.locator('.filter-chip.on', { hasText: 'All' }).waitFor()
    await page.locator('.repo-row.selected', { hasText: 'delta' }).waitFor()
    await page.locator('.batch-bar', { hasText: '1 selected' }).waitFor()
    await shot('18-recently-imported')
    add('epsilon')
    await page.locator('button', { hasText: 'Import folder' }).click()
    await page.locator('.dialog p.muted', { hasText: '1 found' }).waitFor()
    if ((await group.locator('option:checked').innerText()) !== 'Recently imported') throw new Error(await group.locator('option:checked').innerText())
    if (await group.locator('option', { hasText: 'new group' }).count()) throw new Error('offers a second group')
    await page.locator('.dialog button.primary', { hasText: 'Import 1' }).click()
    await page.locator('.repo-row.selected', { hasText: 'epsilon' }).waitFor()
    if ((await page.locator('.group-header', { hasText: 'Recently imported' }).count()) !== 1) throw new Error('group duplicated')
    await page.locator('.batch-bar input[type="checkbox"]').uncheck()
  })

  await step('rejected token is explained and stores nothing', async () => {
    await page.locator('.tab', { hasText: 'Accounts' }).click()
    await page.locator('button', { hasText: 'Add GitLab account' }).first().click()
    await page.fill('.dialog input[type="text"]', serverUrl)
    await page.fill('.dialog input[type="password"]', 'wrong-token')
    await page.locator('.dialog button[type="submit"]').click()
    await page.locator('.error', { hasText: 'read_api' }).waitFor()
    await page.locator('.error').click()
    if (fs.existsSync(credentials) && fs.readFileSync(credentials, 'utf8').includes('wrong-token')) throw new Error('stored')
  })

  await step('valid token goes to the credential helper only', async () => {
    await page.locator('button', { hasText: 'Add GitLab account' }).first().click()
    await page.fill('.dialog input[type="text"]', serverUrl)
    await page.fill('.dialog input[type="password"]', TOKEN)
    await page.locator('.dialog button[type="submit"]').click()
    await page.locator('.account-row', { hasText: 'e2e-user' }).waitFor()
    await shot('14-accounts')
    if (!fs.readFileSync(credentials, 'utf8').includes(TOKEN)) throw new Error('not in helper')
    for (const file of fs.readdirSync(dataDir)) {
      if (fs.readFileSync(path.join(dataDir, file), 'utf8').includes(TOKEN)) throw new Error(`leaked to ${file}`)
    }
  })

  await step('removing an account erases its token', async () => {
    await page.locator('.account-row button', { hasText: 'Remove' }).click()
    await page.locator('.dialog button[type="submit"]').click()
    await page.locator('.account-row').waitFor({ state: 'detached' })
    if (fs.readFileSync(credentials, 'utf8').includes(TOKEN)) throw new Error('still stored')
  })

  await step('batch concurrency setting defaults to 6 and stops at 12', async () => {
    await page.locator('.tab', { hasText: 'Settings' }).click()
    const input = page.locator('.setting', { hasText: 'Repositories processed in parallel' }).locator('input[type=number]')
    await input.waitFor()
    if ((await input.inputValue()) !== '6') throw new Error(`default ${await input.inputValue()}`)
    await input.fill('13')
    if (!(await page.locator('.settings-section', { hasText: 'Repositories processed in parallel' }).locator('.setting-actions button.primary').isDisabled())) throw new Error('13 should be refused')
    await input.fill('12')
    await page.locator('.settings-section', { hasText: 'Repositories processed in parallel' }).locator('.setting-actions button.primary').click()
    await page.locator('.settings-section', { hasText: 'Repositories processed in parallel' }).locator('.setting-actions', { hasText: 'Saved' }).waitFor()
    await shot('17-settings')
  })

  await step('workspaces and settings survive a restart', async () => {
    await app.close()
    const second = await _electron.launch({ args: [ARBOR_APP], timeout: 30000 })
    const reopened = await second.firstWindow()
    await reopened.locator('.sidebar li.current', { hasText: 'Team' }).waitFor({ timeout: 10000 })
    await reopened.waitForFunction(() => document.querySelectorAll('.repo-row').length === 5)
    if ((await reopened.locator('.tabs .tab', { hasText: 'alpha' }).count()) !== 1) throw new Error('tab not restored')
    await reopened.locator('.tab', { hasText: 'Settings' }).click()
    await reopened.locator('.setting', { hasText: 'Repositories processed in parallel' }).locator('input[type=number]').waitFor({ timeout: 10000 })
    const persisted = await reopened.locator('.setting', { hasText: 'Repositories processed in parallel' }).locator('input[type=number]').inputValue()
    if (persisted !== '12') throw new Error(`persisted ${persisted}`)
    await second.close()
  })

  results.push(`console errors: ${consoleErrors.length ? [...new Set(consoleErrors)].join(' | ') : 'none'}`)
  server.close()
  console.log(results.join('\n'))
})().catch((error) => {
  console.log(results.join('\n'))
  console.error('E2E crashed:', error.message)
  process.exit(1)
})
