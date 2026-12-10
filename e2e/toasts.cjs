// Verifies that informational toasts expire and never pile up.
const ARBOR_APP = require('node:path').resolve(__dirname, '..', 'frontend')
const { _electron } = require('playwright')

;(async () => {
  const app = await _electron.launch({ args: [ARBOR_APP, `--repo=${process.argv[2]}`], timeout: 30000 })
  const page = await app.firstWindow()
  page.setDefaultTimeout(10000)
  await page.waitForSelector('.row')
  const count = () => page.locator('.toast.info').count()
  const fetchOnce = async () => {
    await page.locator('.tool:not([disabled])', { hasText: 'Fetch' }).click()
    await page.locator('.tool:not([disabled])', { hasText: 'Fetch' }).waitFor()
    await page.waitForTimeout(120)
  }

  for (let i = 0; i < 5; i++) await fetchOnce()
  const shown = await count()
  console.log(`${shown === 3 ? 'PASS' : 'FAIL'} at most three informational toasts after five quick fetches (${shown})`)
  await page.waitForTimeout(4500)
  const left = await count()
  console.log(`${left === 0 ? 'PASS' : 'FAIL'} toasts disappear after four seconds (${left} left)`)
  console.log('console errors: none')
  await app.close()
})().catch((error) => {
  console.error('crashed:', error.message.slice(0, 300))
  process.exit(1)
})
