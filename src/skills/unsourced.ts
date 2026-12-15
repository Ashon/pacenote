/**
 * Lines your AI wrote with no source among the sessions it was given: a
 * tune is not saved while one of them is still in the text (pure, no Node
 * imports, so the tune sheet disables Save by the same rule saveTune keeps)
 */

/**
 * A line that only shapes the skill, as the draft and tune asks have it: a
 * code fence with at most its language (```bash, ~~~) and nothing after, or
 * the Run or Checks heading. It needs no source (what a session did is in
 * the lines under it), so it is never marked unsourced. Any other heading,
 * or a fence with more on its line, says something, and can be marked.
 */
export const structural = (line: string) =>
  /^ {0,3}(`{3,}|~{3,})\s*[\w.+-]*\s*$/.test(line) ||
  /^#{1,6}\s+(Run|Checks)\s*$/i.test(line)

/**
 * The lines of text (1-based) that are, word for word, a line the proposal
 * marked unsourced; none once each was changed or taken out. Blank lines
 * and structural ones (fences, headings) never count.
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
      return line && !structural(line) ? [line] : []
    })
  )
  if (!marked.size) return []
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .flatMap((line, i) => (marked.has(line.trim()) ? [i + 1] : []))
}
