// The shape skills are guided toward: a '## Run' section with one fenced
// block of exact commands, and '## Checks' with what each should give

/** A SKILL.md line inside a fenced block: its fence, or a code line */
export type CodeKind = 'fence' | 'code'

/**
 * A fence as CommonMark has it: three or more backticks or tildes, indented
 * at most 3 spaces; an opening one may carry an info string (bash), a
 * closing one only spaces
 */
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/

/** The SKILL.md lines (from 1) in fenced code blocks, whatever the line ends */
export function codeLines(text: string): Map<number, CodeKind> {
  const kinds = new Map<number, CodeKind>()
  let open: string | undefined
  text.split(/\r?\n/).forEach((line, i) => {
    const [, fence, rest = ''] = FENCE.exec(line) ?? []
    const closes =
      open &&
      fence &&
      fence[0] === open[0] &&
      fence.length >= open.length &&
      !rest.trim()
    // A backtick fence's info string has no backtick in it
    const opens = !open && fence && !(fence[0] === '`' && rest.includes('`'))
    if (closes || opens) {
      kinds.set(i + 1, 'fence')
      open = open ? undefined : fence
    } else if (open) kinds.set(i + 1, 'code')
  })
  return kinds
}

/** Whether a SKILL.md has a '## Run' section with a fenced block in it */
export function hasRunBlock(text: string): boolean {
  const lines = text.split(/\r?\n/)
  const at = lines.findIndex((line) => /^##\s+Run\s*$/i.test(line.trim()))
  if (at < 0) return false
  const code = codeLines(text)
  for (let n = at + 2; n <= lines.length; n++) {
    if (code.get(n) === 'fence') return true
    if (/^#{1,2}\s/.test(lines[n - 1]!)) return false
  }
  return false
}
