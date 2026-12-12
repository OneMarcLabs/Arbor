// Drives the built Arbor app against a sample repository.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')
const { track, until, failShot } = require('./support.cjs')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const repo = process.argv[2]
const shots = process.argv[3]
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' })
const results = []

async function step(name, work) {
  try {
    await work()
    results.push(`PASS ${name}`)
  } catch (error) {
    await failShot(name)
    results.push(`FAIL ${name}: ${error.message.split('\n').slice(0, 3).join(' ')}`)
  }
}

;(async () => {
  const app = await _electron.launch({ args: [ARBOR_APP, `--repo=${repo}`], timeout: 30000 })
  const page = track(await app.firstWindow())
  const consoleErrors = []
  page.on('console', (message) => message.type() === 'error' && consoleErrors.push(message.text()))
  page.on('pageerror', (error) => consoleErrors.push(String(error)))
  page.setDefaultTimeout(8000)
  // The first capture can fail while the window is still warming up on a virtual display: retry once.
  const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) }).catch(() => page.waitForTimeout(1000).then(() => page.screenshot({ path: path.join(shots, `${name}.png`) })))

  await step('graph renders every commit', async () => {
    await page.waitForSelector('.row')
    const count = await page.locator('.row').count()
    const expected = Number(git('rev-list', '--all', '--count').trim())
    if (count !== expected) throw new Error(`rows ${count}, expected ${expected}`)
    await shot('1-graph')
  })

  await step('sidebar lists refs and stash', async () => {
    await page.locator('.sidebar li', { hasText: 'feature/login' }).first().waitFor()
    await page.locator('.sidebar li', { hasText: 'v0.1' }).first().waitFor()
    await page.locator('.sidebar li', { hasText: 'wip readme' }).first().waitFor()
  })

  await step('stage a single hunk', async () => {
    await page.locator('.changes li', { hasText: 'app.txt' }).first().click()
    await page.waitForSelector('.hunk')
    const hunks = await page.locator('.hunk').count()
    if (hunks !== 2) throw new Error(`hunks ${hunks}`)
    await shot('2-diff')
    await page.locator('.hunk button', { hasText: 'Stage hunk' }).first().click()
    await page.waitForFunction(() => document.querySelectorAll('.hunk').length === 1)
    const staged = git('diff', '--cached')
    if (!staged.includes('line two changed') || staged.includes('thirty-nine')) throw new Error('wrong staged content')
  })

  await step('commit staged hunk', async () => {
    await page.fill('.composer input[placeholder="Summary"]', 'Change line two')
    await page.locator('.composer button.primary').click()
    await page.locator('.row', { hasText: 'Change line two' }).first().waitFor()
    if (git('log', '-1', '--format=%s').trim() !== 'Change line two') throw new Error('commit missing')
  })

  await step('merge conflict is detected and resolved', async () => {
    await page.locator('.sidebar li', { hasText: 'feature/conflict' }).first().click({ button: 'right' })
    await page.locator('.menu li', { hasText: 'Merge into' }).click()
    await page.waitForSelector('.banner')
    await page.locator('.changes li', { hasText: 'conflict.txt' }).first().click()
    await page.waitForSelector('.result')
    await page.waitForFunction(() => document.querySelector('.result').value.includes('<<<<<<<'))
    await shot('3-conflict')
    await page.locator('button', { hasText: 'Use theirs' }).click()
    await page.locator('button', { hasText: 'Save and mark resolved' }).click()
    await page.waitForFunction(() => !document.querySelector('.result'))
    await page.locator('.banner button', { hasText: 'Continue' }).click()
    await page.waitForSelector('.banner', { state: 'detached' })
    if (git('show', 'HEAD:conflict.txt').trim() !== 'theirs') throw new Error('wrong merge result')
    if (git('log', '-1', '--format=%P').trim().split(' ').length !== 2) throw new Error('not a merge commit')
  })

  await step('git refusal on a dirty tree is shown to the user', async () => {
    await page.locator('.row', { hasText: 'Add readme' }).first().click({ button: 'right' })
    await page.locator('.menu li', { hasText: 'Create branch here' }).click()
    await page.fill('.dialog input', 'refused-branch')
    await page.locator('.dialog button[type="submit"]').click()
    await page.locator('.error', { hasText: 'would be overwritten' }).waitFor()
    await page.locator('.error').click()
    if (git('branch', '--list', 'refused-branch').trim()) throw new Error('branch was created')
  })

  await step('dialog creates a branch from a commit', async () => {
    await page.locator('.row', { hasText: "Merge branch 'feature/conflict'" }).first().click({ button: 'right' })
    await page.locator('.menu li', { hasText: 'Create branch here' }).click()
    await page.fill('.dialog input', 'from-dialog')
    await page.locator('.dialog button[type="submit"]').click()
    await page.locator('.sidebar li.current', { hasText: 'from-dialog' }).waitFor()
    await shot('4-branch')
  })

  await step('a commit with several refs shows one and counts the others', async () => {
    // The new branch and main now point at the same commit.
    const refs = page.locator('.row', { hasText: "Merge branch 'feature/conflict'" }).first().locator('.col-refs')
    await refs.locator('.chip-more', { hasText: '+1' }).waitFor()
    if ((await refs.locator('.chip').count()) !== 2) throw new Error(`${await refs.locator('.chip').count()} chips`)
    if ((await refs.locator('.chip').first().innerText()) !== 'from-dialog') throw new Error('the checked-out branch is not the one shown')
    const title = await refs.getAttribute('title')
    if ((title ?? '').split('\n').sort().join(',') !== 'from-dialog,main') throw new Error(`tooltip ${title}`)
    const cell = await refs.boundingBox(), more = await refs.locator('.chip-more').boundingBox()
    if (more.x + more.width > cell.x + cell.width + 0.5) throw new Error('the count is cut off')
  })

  await step('terminal runs a command in the repository', async () => {
    await page.locator('.toolbar button', { hasText: 'Terminal' }).click()
    // Type only once the shell has answered, which the terminal marks on its element; reading the
    // prompt from the page depends on how xterm renders. Then wait for the file instead of sleeping.
    await page.locator('.terminal-panel[data-ready]').waitFor({ timeout: 30000 })
    await page.locator('.xterm').click()
    await page.keyboard.type('touch from-terminal.marker\n')
    const marker = path.join(repo, 'from-terminal.marker')
    await until(() => fs.existsSync(marker), 'the command to run in the terminal', { timeout: 20000 })
    await shot('5-terminal')
    git('ls-files', '--error-unmatch', '--others', 'from-terminal.marker')
  })

  await step('terminals keep running while hidden, open in tabs and close with their shell', async () => {
    const typeIn = async (text) => {
      await page.locator('.terminal-host .xterm').click()
      await page.keyboard.type(`${text}\n`)
    }
    const made = (name) => until(() => fs.existsSync(path.join(repo, name)), `${name} to be written`, { timeout: 20000 })
    const toggle = page.locator('.toolbar button', { hasText: 'Terminal' })
    await typeIn('ARBOR_KEPT=yes')
    await toggle.click()
    await page.locator('.terminal-view').waitFor({ state: 'detached' })
    await toggle.click()
    await page.locator('.terminal-tab.active', { hasText: /^sh$/ }).waitFor()
    // The same shell is back: it still has the variable set before the panel was hidden.
    await typeIn('[ "$ARBOR_KEPT" = yes ] && touch kept.marker')
    await made('kept.marker')
    await page.locator('button[aria-label="New terminal"]').click()
    await page.locator('.terminal-tab.active', { hasText: /^sh 2$/ }).waitFor()
    await page.locator('.terminal-panel[data-ready]').waitFor({ timeout: 30000 })
    await typeIn('[ -z "$ARBOR_KEPT" ] && touch second.marker')
    await made('second.marker')
    await shot('6-terminal-tabs')
    // The menu beside the + lists the shells found here; any of them opens in a tab of its own.
    await page.locator('button[aria-label="New terminal with another shell"]').click()
    await page.locator('ul.menu li[role=menuitem]', { hasText: '(default)' }).click()
    await page.locator('.terminal-tab.active', { hasText: /^sh 3$/ }).waitFor()
    await page.locator('.terminal-tab.active .tab-close').click()
    await until(async () => (await page.locator('.terminal-tab').count()) === 2, 'the third tab to close')
    await page.locator('.terminal-tab', { hasText: /^sh$/ }).click()
    await typeIn('touch first-again.marker')
    await made('first-again.marker')
    // A shell that ends closes its tab, and closing the last tab hides the panel.
    await typeIn('exit')
    await until(async () => (await page.locator('.terminal-tab').count()) === 1, 'the tab of the ended shell to close')
    await page.locator('.terminal-tab.active', { hasText: /^sh 2$/ }).waitFor()
    await page.locator('.terminal-tab.active .tab-close').click()
    await page.locator('.terminal-view').waitFor({ state: 'detached' })
  })

  await step('reflog panel shows entries', async () => {
    await page.locator('.toolbar button', { hasText: 'Reflog' }).click()
    await page.locator('.reflog li').first().waitFor()
  })

  results.push(`console errors: ${consoleErrors.length ? consoleErrors.join(' | ') : 'none'}`)
  await app.close()
  console.log(results.join('\n'))
})().catch((error) => {
  console.log(results.join('\n'))
  console.error('E2E crashed:', error.message)
  process.exit(1)
})
