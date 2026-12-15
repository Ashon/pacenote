/**
 * Lines your AI wrote with no source among the sessions it was given: a
 * tune is not saved while one of them is still in the text (pure, no Node
 * imports, so the tune sheet disables Save by the same rule saveTune keeps)
 */

/**
 * The lines of text (1-based) that are, word for word, a line the proposal
 * marked unsourced; none once each was changed or taken out. Blank lines
 * never count.
 */
export function unsourcedLeft(
  tune: {
    text: string
    lines: readonly { line: number; unsourced?: true }[]
  },
  text: string
): number[] {
  const proposed = tune.text.replace(/\r\n?/g, '\n').split('\n')
  const marked = new Set(
    tune.lines.flatMap((entry) => {
      const line = entry.unsourced ? proposed[entry.line - 1]?.trim() : ''
      return line ? [line] : []
    })
  )
  if (!marked.size) return []
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .flatMap((line, i) => (marked.has(line.trim()) ? [i + 1] : []))
}
