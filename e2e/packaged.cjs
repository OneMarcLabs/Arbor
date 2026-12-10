// Smoke test of a packaged build: backend starts, graph renders, terminal opens.
const { _electron } = require('playwright')
const [executable, repo, shot] = process.argv.slice(2)
;(async () => {
  const errors = []
  const app = await _electron.launch({ executablePath: executable, args: [`--repo=${repo}`], timeout: 30000 })
  const page = await app.firstWindow()
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  page.setDefaultTimeout(15000)
  const result = {}
  await page.waitForSelector('.row')
  result.rows = await page.locator('.row').count()
  result.packaged = await app.evaluate(({ app }) => app.isPackaged)
  // The main process may be an ES module, where `require` does not exist: build one.
  result.backendPath = await app.evaluate(() => {
    const { existsSync } = process.getBuiltinModule('node:fs')
    const { join } = process.getBuiltinModule('node:path')
    return ['Arbor.Host.JsonRpc', 'Arbor.Host.JsonRpc.exe'].some((name) => existsSync(join(process.resourcesPath, 'backend', name)))
  })
  result.pty = await app.evaluate(async ({ app }) => {
    const pty = process.getBuiltinModule('node:module').createRequire(`${app.getAppPath()}/`)('node-pty')
    return await new Promise((resolve) => {
      const t = pty.spawn('/bin/sh', ['-c', 'echo pty-ok'], {})
      let out = ''
      t.onData((d) => (out += d))
      t.onExit(() => resolve(out.trim()))
    })
  }).catch((e) => `error: ${e.message}`)
  await page.screenshot({ path: shot })
  result.errors = errors
  console.log(JSON.stringify(result))
  await app.close()
})().catch((e) => { console.log('FAIL', e.message); process.exit(1) })
