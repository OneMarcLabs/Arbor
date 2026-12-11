// After a commit, Arbor offers to push and open the merge request, using the link the server prints.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')
const { track, until, failShot } = require('./support.cjs')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const [scratch, dataDir, shots] = process.argv.slice(2)
const repo = path.join(scratch, 'work')
const remote = path.join(scratch, 'remote.git')
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
const WEB = 'https://gitlab.example.test/acme/demo'
const CREATE = `${WEB}/-/merge_requests/new?merge_request%5Bsource_branch%5D=feat%2Fx`
const VIEW = `${WEB}/-/merge_requests/7`

// The remote's hook prints what GitLab prints after a push; the file "mode" picks which hint.
fs.mkdirSync(scratch, { recursive: true })
git(scratch, 'init', '-q', '--bare', '--initial-branch=main', remote)
fs.writeFileSync(path.join(remote, 'hooks', 'post-receive'), `#!/bin/sh
case "$(cat mode 2>/dev/null)" in
  create) printf '\\nTo create a merge request for feat/x, visit:\\n  %s\\n\\n' '${CREATE}' ;;
  view) printf '\\nView merge request for feat/x:\\n  %s\\n\\n' '${VIEW}' ;;
esac
`, { mode: 0o755 })
const hint = (mode) => fs.writeFileSync(path.join(remote, 'mode'), mode)
git(scratch, 'init', '-q', '--initial-branch=main', repo)
for (const [key, value] of [['user.name', 'E2E'], ['user.email', 'e2e@example.test'], ['commit.gpgsign', 'false']]) git(repo, 'config', key, value)
fs.writeFileSync(path.join(repo, 'a.txt'), 'a\n')
git(repo, 'add', '.')
git(repo, 'commit', '-qm', 'Initial commit')
// The web address comes from the remote's URL; pushes go to the local bare repository.
git(repo, 'remote', 'add', 'origin', `${WEB}.git`)
git(repo, 'config', 'remote.origin.pushurl', remote)
git(repo, 'push', '-q', 'origin', 'main')
git(repo, 'switch', '-qc', 'feat/x')

const results = []
const step = async (name, work) => { try { await work(); results.push(`PASS ${name}`) } catch (e) { await failShot(name); results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`) } }

;(async () => {
  const app = await _electron.launch({ args: [ARBOR_APP, `--repo=${repo}`], timeout: 30000 })
  const page = track(await app.firstWindow())
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.setDefaultTimeout(10000)
  // Record the pages instead of opening a real browser.
  await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (url) => { globalThis.opened.push(url) } })
  const opened = () => app.evaluate(() => globalThis.opened.splice(0))
  const toast = (text) => page.locator('.toast.info', { hasText: text }).last()
  const commit = async (file, message, button = 'Commit') => {
    fs.writeFileSync(path.join(repo, file), `${message}\n`)
    // Arbor refreshes when its window gains focus, as it does after an edit in another program.
    // A refresh asked for while another one runs is not repeated, so ask until the file is listed.
    const item = page.locator('.file-list li', { hasText: file })
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await until(async () => {
      if ((await item.count()) > 0) return true
      await page.waitForTimeout(500)
      if ((await item.count()) === 0) await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      return false
    }, `${file} to be listed`)
    // The Stage button shows on hover, and a refresh of the list in between takes the hover away.
    await until(async () => {
      await item.hover()
      return item.locator('button', { hasText: /^Stage$/ }).click({ timeout: 1500 }).then(() => true, () => false)
    }, `the Stage button of ${file}`)
    await page.locator('.file-list li', { hasText: file }).locator('button', { hasText: /^Unstage$/ }).waitFor({ state: 'attached' })
    await page.fill('.composer input[placeholder="Summary"]', message)
    await page.locator('.composer-actions button', { hasText: new RegExp(`^${button.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).click()
  }
  // For the checks that no offer shows: the composer empties once the commit is made, and the
  // offer, when there is one, follows it at once. The short wait after that is for an offer that
  // should not come, so there is no state to wait for.
  const committed = async () => {
    await until(async () => (await page.inputValue('.composer input[placeholder="Summary"]')) === '', 'the commit to be made')
    await page.waitForTimeout(500)
  }
  const dismissToasts = async () => { for (const close of await page.locator('.toast .toast-close').all()) await close.click().catch(() => {}) }
  await page.waitForSelector('.row')

  await step('a commit on a work branch offers to push and open the merge request', async () => {
    hint('create')
    await commit('b.txt', 'Add b')
    const offer = toast('Committed to feat/x.')
    await offer.waitFor()
    const labels = await offer.locator('.toast-actions button').allInnerTexts()
    if (labels.join('|') !== 'Push|Push and open merge request') throw new Error(labels.join('|'))
    await page.screenshot({ path: `${shots}/mr-offer.png` })
  })

  await step('Push and open merge request pushes and opens the link GitLab printed', async () => {
    await toast('Committed to feat/x.').locator('button', { hasText: 'Push and open merge request' }).click()
    await toast('The merge request page opened').waitFor()
    if (git(remote, 'rev-parse', 'feat/x') !== git(repo, 'rev-parse', 'HEAD')) throw new Error('not pushed')
    if (git(repo, 'rev-parse', '--abbrev-ref', 'feat/x@{upstream}') !== 'origin/feat/x') throw new Error('no upstream')
    const urls = await opened()
    if (JSON.stringify(urls) !== JSON.stringify([CREATE])) throw new Error(JSON.stringify(urls))
  })

  await step('Commit & push pushes at once and offers to view the open merge request', async () => {
    await dismissToasts()
    hint('view')
    await commit('c.txt', 'Add c', 'Commit & push')
    const done = toast('A merge request is already open')
    await done.waitFor()
    if (git(remote, 'rev-parse', 'feat/x') !== git(repo, 'rev-parse', 'HEAD')) throw new Error('not pushed')
    if ((await opened()).length) throw new Error('opened without being asked')
    await page.screenshot({ path: `${shots}/mr-view.png` })
    await done.locator('button', { hasText: 'View merge request' }).click()
    const urls = await opened()
    if (JSON.stringify(urls) !== JSON.stringify([VIEW])) throw new Error(JSON.stringify(urls))
  })

  await step('without a hint from the server the page is built from the remote address', async () => {
    await dismissToasts()
    hint('none')
    await page.locator('.sidebar li', { hasText: /^feat\/x/ }).first().click({ button: 'right' })
    await page.locator('ul.menu li[role=menuitem]', { hasText: /^Open merge request$/ }).click()
    const urls = []
    await until(async () => urls.push(...(await opened())) > 0, 'the page to open').catch(() => {})
    if (JSON.stringify(urls) !== JSON.stringify([CREATE])) throw new Error(JSON.stringify(urls))
  })

  await step('mainline branches and amended commits are not offered a merge request', async () => {
    await dismissToasts()
    await page.fill('.composer input[placeholder="Summary"]', 'Amend c')
    await page.locator('.composer label', { hasText: 'Amend previous commit' }).locator('input').check()
    if (!(await page.locator('.composer-actions button', { hasText: 'Commit & push' }).isDisabled())) throw new Error('Commit & push enabled while amending')
    await page.locator('.composer-actions button.primary').click()
    await committed()
    if (await page.locator('.toast', { hasText: 'Committed to' }).count()) throw new Error('offered after an amend')
    git(repo, 'switch', '-q', 'main')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await commit('d.txt', 'Add d on main')
    await committed()
    if (await page.locator('.toast', { hasText: 'Committed to' }).count()) throw new Error('offered on main')
  })

  await step('the offer can be turned off in Settings', async () => {
    git(repo, 'switch', '-q', 'feat/x')
    const settings = path.join(dataDir, 'settings.json')
    fs.writeFileSync(settings, JSON.stringify([{ batchConcurrency: 6, updateFeedUrl: null, offerMergeRequest: false }]))
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await commit('e.txt', 'Add e')
    await committed()
    if (await page.locator('.toast', { hasText: 'Committed to' }).count()) throw new Error('offered while turned off')
  })

  for (const line of results) console.log(line)
  console.log(`console errors: ${errors.length ? errors.join(' | ') : 'none'}`)
  await app.close()
  process.exit(results.some((line) => line.startsWith('FAIL')) ? 1 : 0)
})().catch((error) => {
  console.error('crashed:', error.message.slice(0, 300))
  process.exit(1)
})
