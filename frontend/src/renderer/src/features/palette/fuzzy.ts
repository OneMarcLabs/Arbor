/** Scores how well a query matches a text; null means no match, higher is better. */
export function fuzzyScore(query: string, text: string): number | null {
  const needle = query.toLowerCase()
  const haystack = text.toLowerCase()
  if (!needle) return 0

  const index = haystack.indexOf(needle)
  if (index >= 0) return 1000 - index

  let position = -1
  let gaps = 0
  for (const character of needle) {
    const next = haystack.indexOf(character, position + 1)
    if (next < 0) return null
    if (position >= 0) gaps += next - position - 1
    position = next
  }
  return 500 - gaps
}
