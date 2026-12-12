/** The name a ref shows in the graph: `HEAD -> main` is main and `tag: v1.0` is v1.0. */
export function refLabel(ref: string): string {
  return ref.replace(/^HEAD -> /, '').replace(/^tag: /, '')
}

/**
 * The graph has room for one ref per commit: the first one shows, and the others are counted.
 * Git lists the checked-out branch first, so it is the one that stays visible.
 */
export function splitRefs(refs: readonly string[]): { shown: string | null; hidden: string[] } {
  return { shown: refs[0] ?? null, hidden: refs.slice(1) }
}
