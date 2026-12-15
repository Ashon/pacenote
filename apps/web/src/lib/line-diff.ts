/** A line of a diff: kept, taken out or put in, with its line in each side */
export type DiffLine =
  | { kind: 'same'; text: string; was: number; now: number }
  | { kind: 'out'; text: string; was: number }
  | { kind: 'in'; text: string; now: number }

/**
 * The lines two texts share and differ by (longest common subsequence),
 * whatever their line ends
 */
export function lineDiff(was: string, now: string): DiffLine[] {
  // CRLF and LF are the same line end here: only real changes show
  const a = was.split(/\r?\n/)
  const b = now.split(/\r?\n/)
  // How long a common run is from each pair of lines on
  const run: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  )
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      run[i]![j] =
        a[i] === b[j]
          ? run[i + 1]![j + 1]! + 1
          : Math.max(run[i + 1]![j]!, run[i]![j + 1]!)
  const lines: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push({ kind: 'same', text: a[i]!, was: i + 1, now: j + 1 })
      i++
      j++
    } else if (
      i < a.length &&
      (j === b.length || run[i + 1]![j]! >= run[i]![j + 1]!)
    ) {
      lines.push({ kind: 'out', text: a[i]!, was: i + 1 })
      i++
    } else {
      lines.push({ kind: 'in', text: b[j]!, now: j + 1 })
      j++
    }
  }
  return lines
}

/**
 * Only the changes and a few lines around each, the rest folded: null
 * stands for lines left out between
 */
export function aroundChanges(lines: DiffLine[], context = 2) {
  const near = new Set<number>()
  lines.forEach((line, index) => {
    if (line.kind === 'same') return
    for (let k = index - context; k <= index + context; k++) near.add(k)
  })
  const shown: (DiffLine | null)[] = []
  lines.forEach((line, index) => {
    if (near.has(index)) shown.push(line)
    else if (shown.at(-1) !== null) shown.push(null)
  })
  return shown
}
