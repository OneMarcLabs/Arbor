/** Empty means the built-in feed; anything else must be an http or https address without credentials. */
export function feedUrlProblem(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'Use an http or https address.'
    if (url.username || url.password) return 'Leave credentials out of the address.'
    return null
  } catch {
    return 'Enter a full address, for example https://example.com/arbor/.'
  }
}
