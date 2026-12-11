// Shared by the suites: waiting for a state instead of sleeping, and a screenshot of the window
// when a step fails, so a failure on a hosted runner can be understood without running it again.
const path = require('node:path')

const suite = path.basename(require.main?.filename ?? 'suite', '.cjs')
let current = null
let failures = 0

/** Remembers the window whose screenshot is kept when a step fails. */
function track(page) {
  current = page
  return page
}

/** Waits until `check` returns a truthy value and returns it; throws with `what` when it never does. */
async function until(check, what, { timeout = 10000, interval = 100 } = {}) {
  const deadline = Date.now() + timeout
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() >= deadline) throw new Error(`timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
}

/** Keeps a screenshot of the tracked window in E2E_FAIL_SHOTS. Never throws: it runs while a step is failing. */
async function failShot(step) {
  const folder = process.env.E2E_FAIL_SHOTS
  if (!folder || !current) return
  const name = `failed-${suite}-${String(++failures).padStart(2, '0')}-${step.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)}.png`
  await current.screenshot({ path: path.join(folder, name) }).catch(() => {})
}

module.exports = { track, until, failShot }
