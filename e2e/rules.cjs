// Verifies applying, re-applying and rejecting workspace rules files from the UI.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')
const { track, failShot } = require('./support.cjs')
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const [repos, dataDir, shots, scratch] = process.argv.slice(2)
const rules = path.join(scratch, 'demo.arbor-rules.jsonc')
fs.writeFileSync(rules, JSON.stringify({
  root: repos,
  rules: [
    { match: 'nested/*', workspace: 'Demo', group: 'Nested' },
    { match: '*', workspace: 'Demo', group: 'Top level' }
  ]
}))
const broken = path.join(scratch, 'broken.arbor-rules.jsonc')
fs.writeFileSync(broken, '{ "root": "/tmp", "rules": [ { "match": "*", "workspace": "Demo" } ] }')

let failures = 0
async function step(name, work) {
  try { await work(); console.log(`PASS ${name}`) } catch (error) { failures++; await failShot(name); console.log(`FAIL ${name}: ${error.message.slice(0, 400)}`) }
}
const expectEqual = (actual, expected, what) => { if (actual !== expected) throw new Error(`${what}: expected ${expected}, got ${actual}`) }

;(async () => {
  const app = await _electron.launch({ args: [ARBOR_APP], timeout: 30000 })
  const page = track(await app.firstWindow())
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.setDefaultTimeout(15000)
  await page.setViewportSize({ width: 1300, height: 760 }).catch(() => {})
  await page.waitForSelector('.workspaces')
  const pick = (file) => app.evaluate(({ dialog }, chosen) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen] }) }, file)
  const dialog = page.locator('.rules-dialog')

  await step('preview shows the workspaces and groups without writing', async () => {
    await pick(rules)
    await page.locator('button', { hasText: 'Apply rules...' }).click()
    await dialog.getByText('3 repositories found').waitFor()
    await dialog.locator('.rules-workspace-head', { hasText: 'Demo' }).click()
    await dialog.locator('.rules-groups li', { hasText: 'Nested' }).waitFor()
    expectEqual(await dialog.locator('.rules-change').innerText(), 'new workspace', 'change')
    expectEqual(fs.existsSync(path.join(dataDir, 'workspaces.json')), false, 'nothing written')
    await page.screenshot({ path: path.join(shots, 'rules-preview.png') })
  })

  await step('apply creates the workspace and marks it as built by rules', async () => {
    await dialog.locator('button.primary', { hasText: 'Apply' }).click()
    await dialog.waitFor({ state: 'detached' })
    await page.locator('.rules-chip', { hasText: 'demo.arbor-rules.jsonc' }).waitFor()
    await page.locator('.group-header', { hasText: 'Nested' }).waitFor()
    await page.locator('.repo-row', { hasText: 'gamma' }).waitFor()
    expectEqual(await page.locator('.group-header', { hasText: 'Top level' }).count(), 1, 'top level group')
  })

  await step('re-apply reports a new repository and adds it', async () => {
    execFileSync('git', ['init', '-q', path.join(repos, 'delta')])
    await page.locator('button', { hasText: 'Re-apply rules' }).click()
    await dialog.locator('.rules-change', { hasText: '1 added' }).waitFor()
    await dialog.locator('button.primary', { hasText: 'Apply' }).click()
    await dialog.waitFor({ state: 'detached' })
    await page.locator('.repo-row', { hasText: 'delta' }).waitFor()
    await page.screenshot({ path: path.join(shots, 'rules-applied.png') })
  })

  await step('an invalid file explains the problem and cannot be applied', async () => {
    await pick(broken)
    await page.locator('button', { hasText: 'Apply rules...' }).click()
    await dialog.locator('.rules-error', { hasText: 'rules[0].group' }).waitFor()
    expectEqual(await dialog.locator('button.primary').isDisabled(), true, 'apply disabled')
    await dialog.locator('button', { hasText: 'Cancel' }).click()
  })

  // Optional: preview a real rules file read-only, for example a team's, against its real checkout.
  if (process.env.REAL_RULES) {
    await step('real rules file previews the full checkout', async () => {
      await pick(process.env.REAL_RULES)
      await page.locator('button', { hasText: 'Apply rules...' }).click()
      await dialog.locator('.rules-workspace').first().waitFor({ timeout: 30000 })
      console.log('  real preview:', (await dialog.locator('p').nth(1).innerText()).split('.')[0], '|', (await dialog.locator('.rules-workspace-head').allInnerTexts()).map((text) => text.replace(/\n/g, ' ')).join(' | '))
      await dialog.locator('.rules-workspace-head').first().click()
      await page.screenshot({ path: path.join(shots, 'rules-real.png') })
      await dialog.locator('button', { hasText: 'Cancel' }).click()
    })
  }

  console.log(`console errors: ${errors.length ? errors.join(' | ') : 'none'}`)
  await app.close()
  process.exit(failures ? 1 : 0)
})().catch((error) => {
  console.error('crashed:', error.message.slice(0, 300))
  process.exit(1)
})
