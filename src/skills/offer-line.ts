/**
 * The line a session's first message names your skills with (H13): pure, no
 * Node imports, so the app's screens show the same words (offer.ts matches)
 */

/**
 * The line a session's first message names the skills with ('' for none).
 * In English, as the rest of the first message.
 */
export function skillLine(
  skills: readonly { name: string; version: number }[]
): string {
  if (!skills.length) return ''
  const named = skills.map((s) => `${s.name} (v${s.version})`).join(', ')
  return `Pacenote skills that fit this task: ${named}. Use them when they help.`
}

/**
 * The message with the line put in: after the task (its </task> line), else
 * at its end
 */
export function withSkillLine(message: string, line: string): string {
  if (!line) return message
  const lines = message.split('\n')
  const end = lines.findIndex((each) => each.trim() === '</task>')
  if (end < 0) return `${message.trimEnd()}\n\n${line}`
  lines.splice(end + 1, 0, line)
  return lines.join('\n')
}
