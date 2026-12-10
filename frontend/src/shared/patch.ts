export interface Hunk {
  header: string
  lines: string[]
}

export interface ParsedPatch {
  fileHeader: string
  hunks: Hunk[]
}

export function parsePatch(diff: string): ParsedPatch {
  const lines = diff.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()

  const firstHunk = lines.findIndex((line) => line.startsWith('@@ '))
  if (firstHunk < 0) return { fileHeader: lines.join('\n'), hunks: [] }

  const hunks: Hunk[] = []
  for (const line of lines.slice(firstHunk)) {
    if (line.startsWith('@@ ')) hunks.push({ header: line, lines: [] })
    else hunks[hunks.length - 1].lines.push(line)
  }
  return { fileHeader: lines.slice(0, firstHunk).join('\n'), hunks }
}

/** Builds a patch containing only the given hunk, suitable for `git apply`. */
export function hunkPatch(patch: ParsedPatch, index: number): string {
  const hunk = patch.hunks[index]
  return [patch.fileHeader, hunk.header, ...hunk.lines].join('\n') + '\n'
}
