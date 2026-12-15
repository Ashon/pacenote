import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { redactSecrets } from '../broker/redact.js'
import { claudeSkill, codexSkills, typedSkills } from './used.js'

/**
 * What a Claude Code or Codex session did, read from its own log, for repeated
 * work (repeats.ts) and the draft of a skill from it (draft.ts):
 * - steps: the commands and tools it ran, as short labels ("git commit",
 *   "gh pr create", "pacenote: close_task"), in the order it first ran each.
 *   Reading, searching and editing files is in every session, so it is no
 *   step; a step is what makes one kind of work unlike another.
 * - said: what you typed, what it answered and what it ran, short, for your
 *   AI to write a skill from. Secrets are redacted as it is read.
 * Kept by file while it stays the same size, so a recap counted again reads
 * only what changed.
 */

export interface Transcript {
  steps: string[]
  said: { who: 'you' | 'ai' | 'ran'; text: string }[]
  /**
   * What you said and what ran, in order, for what came after a skill was
   * used (src/skills/uses.ts): each thing you typed (its skills typed as
   * /name), each tool call's steps and the skills it loaded
   */
  timeline?: Moment[]
}

export type Moment =
  | { kind: 'you'; text: string; typed: string[] }
  | { kind: 'ran'; steps: string[]; skills: string[] }

/** The most moments a session keeps */
const MOMENTS = 600

/** The most steps a session keeps */
export const STEPS = 40
/** The most it keeps of what was said, and of each thing said */
const SAID = 200
const SAID_CHARS = 600

/** Programs that read, search or shape text: in every session alike */
const PLAIN = new Set([
  'awk', 'basename', 'bat', 'cat', 'cd', 'chmod', 'cp', 'cut', 'date', 'diff',
  'dirname', 'echo', 'env', 'export', 'false', 'fd', 'file', 'find', 'grep',
  'head', 'jq', 'less', 'ls', 'mkdir', 'more', 'mv', 'nl', 'printf', 'pwd',
  'readlink', 'realpath', 'rg', 'rm', 'sed', 'set', 'sleep', 'sort', 'source',
  'stat', 'tail', 'tee', 'test', 'touch', 'tr', 'tree', 'true', 'uniq', 'wc',
  'which', 'xargs', '[', 'apply_patch',
]) // prettier-ignore

/**
 * Programs that run a script: the script is the step ("python3 release.py");
 * code given inline (-c, -e, a heredoc) is like reading files, no step
 */
const SCRIPTS = new Set([
  'python', 'python3', 'node', 'bash', 'sh', 'zsh', 'ruby', 'perl', 'tsx',
  'ts-node',
]) // prettier-ignore
const SCRIPT_FILE = /^[\w./-]+\.(py|js|mjs|cjs|ts|mts|sh|bash|zsh|rb|pl)$/

/**
 * A step as it is kept and given to your AI: one line, no markup (< >), no
 * control characters, short. Labels come from what a session ran, which
 * anything may have written.
 */
export function stepLabel(text: string): string | undefined {
  const label = text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  return label || undefined
}

/** Programs whose first word, or two, after them say what they did */
const TWO_WORDS = new Set(['gh', 'kubectl', 'docker', 'aws', 'gcloud', 'az'])
const ONE_WORD = new Set([
  'git', 'pnpm', 'npm', 'yarn', 'bun', 'cargo', 'go', 'make', 'uv', 'poetry',
  'terraform', 'helm', 'brew', 'swift', 'xcodebuild', 'fastlane', 'just',
  'rex', 'rex-crew', 'oc-sandbox', 'launchctl', 'vitest', 'pytest', 'tsc',
  'eslint', 'prettier', 'playwright', 'deno', 'mvn', 'gradle', 'pip', 'dotnet',
]) // prettier-ignore
/** Wrappers that run the program after them */
const WRAPPERS = new Set(['sudo', 'time', 'npx', 'bunx', 'exec', 'nohup'])

/** A word that names something (a subcommand), not a value or a path */
const WORD = /^[a-z][a-z0-9:_-]*$/

/** The step a shell command is, part by part: "git commit", "gh pr create" */
export function shellSteps(command: string): string[] {
  const steps: string[] = []
  for (const part of commandsOf(command).split(/&&|\|\||;|\||\n/)) {
    const words = part.trim().split(/\s+/).filter(Boolean)
    while (
      words.length &&
      (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0] ?? '') ||
        WRAPPERS.has(words[0] ?? '') ||
        LEADS.has(words[0] ?? ''))
    )
      words.shift()
    const first = words.shift()
    if (!first || KEYWORDS.has(first)) continue
    let program = path.basename(first.replace(/^['"(]+|['")]+$/g, ''))
    if (!WORD.test(program) || PLAIN.has(program)) continue
    if (SCRIPTS.has(program)) {
      const script = words.find((word) => !word.startsWith('-'))
      // python3 -c "...", node -e, bash <<EOF: code inline, no step
      if (words[0]?.match(/^-[ce]$/) || !script || !SCRIPT_FILE.test(script))
        continue
      const label = stepLabel(`${program} ${path.basename(script)}`)
      if (label) steps.push(label)
      continue
    }
    // pnpm run check and pnpm check are one step; pnpm exec x is x
    if (['pnpm', 'npm', 'yarn', 'bun'].includes(program) && words[0] === 'run')
      words.shift()
    if (['pnpm', 'npm', 'yarn'].includes(program) && words[0] === 'exec') {
      words.shift()
      program = words.shift() ?? program
    }
    const take = TWO_WORDS.has(program) ? 2 : ONE_WORD.has(program) ? 1 : 0
    const label = [program]
    for (let i = 0; i < words.length && label.length <= take; i++) {
      const word = words[i] ?? ''
      if (word.startsWith('-')) {
        // git -C <folder>, git -c <key=value>: the value is no subcommand
        if (program === 'git' && (word === '-C' || word === '-c')) i++
        continue
      }
      if (!WORD.test(word)) break
      label.push(word)
    }
    const step = stepLabel(label.join(' '))
    if (step) steps.push(step)
  }
  return steps
}

/** Shell words that lead a command: the command is the word after them */
const LEADS = new Set([
  'do',
  'then',
  'else',
  'elif',
  'if',
  'while',
  'until',
  '!',
])
/** Shell words that are no command, nor lead one on their line */
const KEYWORDS = new Set(
  'for done fi esac case select function in { } [[ ]] ( )'.split(' ')
)

/**
 * A command line without what it hands a program as text: quoted strings
 * and heredoc bodies (cat <<'EOF' ... EOF), so code written into a file or a
 * script is not read as commands. Read in one pass, as the shell would: a
 * quote opens only outside another, and a heredoc's body runs to a line that
 * starts with its word (what follows that word on the line is read on); a
 * quote or a << with no end is text like any other.
 */
function commandsOf(command: string): string {
  let out = ''
  let pending: string[] = []
  let i = 0
  while (i < command.length) {
    const c = command[i]!
    if (c === '\\') {
      out += command.slice(i, i + 2)
      i += 2
      continue
    }
    if (c === "'" || c === '"') {
      const end = quoteEnd(command, i)
      if (end < 0) {
        out += c
        i++
        continue
      }
      out += c + c
      i = end + 1
      continue
    }
    if (c === '<' && command.startsWith('<<', i) && command[i + 2] !== '<') {
      const heredoc = /^<<-?[ \t]*(['"]?)([A-Za-z_][\w-]*)\1/.exec(
        command.slice(i)
      )
      if (heredoc) {
        pending.push(heredoc[2]!)
        out += ' '
        i += heredoc[0].length
        continue
      }
    }
    if (c === '\n' && pending.length) {
      const after = bodiesEnd(command, i + 1, pending)
      pending = []
      out += '\n'
      i = after ?? i + 1
      continue
    }
    out += c
    i++
  }
  return out
}

/** Where a quote opened at start closes, or -1 when it never does */
function quoteEnd(command: string, start: number): number {
  const quote = command[start]
  for (let j = start + 1; j < command.length; j++) {
    if (quote === '"' && command[j] === '\\') j++
    else if (command[j] === quote) return j
  }
  return -1
}

/**
 * Where heredocs' bodies end, each after the one before: just after the word
 * on the line that ends the last; undefined when one has no such line
 */
function bodiesEnd(
  command: string,
  from: number,
  words: string[]
): number | undefined {
  let at = from
  for (const word of words) {
    const end = new RegExp(`^[ \\t]*${word}(?![\\w-])`, 'm').exec(
      command.slice(at)
    )
    if (!end) return undefined
    at += end.index + end[0].length
  }
  return at
}

/** A tool call's step, by the tool's name and what it was given */
export function toolStep(name: string, input: unknown): string[] {
  const given = (input ?? {}) as Record<string, unknown>
  if (name === 'Bash' || name === 'shell' || name === 'exec_command') {
    const command = given.command ?? given.cmd
    const text = Array.isArray(command)
      ? argvCommand(command)
      : String(command ?? '')
    return shellSteps(text)
  }
  if (name === 'Skill' && typeof given.skill === 'string') {
    // A skill's name (a plugin's as plugin:name), nothing else
    const skill = /^[\w.:-]{1,80}$/.exec(given.skill.trim())?.[0]
    return skill ? [`skill ${skill}`] : []
  }
  if (name === 'Task' || name === 'Agent') return ['subagent']
  if (name === 'WebSearch' || name === 'web_search') return ['web search']
  if (name === 'WebFetch') return ['web fetch']
  // MCP tools, as the tools name them: mcp__<server>__<tool>
  const mcp =
    /^mcp__([A-Za-z0-9-]+(?:_[A-Za-z0-9-]+)*?)__([A-Za-z0-9_-]{1,64})$/.exec(
      name
    )
  if (mcp) return [`${mcp[1]}: ${mcp[2]}`].flatMap((l) => stepLabel(l) ?? [])
  return []
}

const short = (text: string) => {
  const one = redactSecrets(text).replace(/\s+/g, ' ').trim()
  return one.length > SAID_CHARS ? `${one.slice(0, SAID_CHARS)}...` : one
}

/** A Codex command, as its log keeps it: a string, or argv */
function codexCommand(payload: Record<string, unknown>): string | undefined {
  const fromArgs = () => {
    try {
      const args = JSON.parse(String(payload.arguments)) as Record<
        string,
        unknown
      >
      return args.command ?? args.cmd
    } catch {
      return undefined
    }
  }
  const command =
    payload.type === 'local_shell_call'
      ? (payload.action as { command?: unknown } | undefined)?.command
      : fromArgs()
  if (Array.isArray(command)) return argvCommand(command)
  return typeof command === 'string' ? command : undefined
}

/** argv as a command line: a shell's -c script, else the words joined */
function argvCommand(argv: unknown[]): string {
  const words = argv.map(String)
  const shell = /(^|\/)(ba|z)?sh$/.test(words[0] ?? '')
  return shell && words.some((w) => /^-l?c$/.test(w))
    ? (words.at(-1) ?? '')
    : words.join(' ')
}

function textOf(content: unknown, types: readonly string[]): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((part: { type?: string; text?: string }) =>
      part.type && types.includes(part.type) ? (part.text ?? '') : ''
    )
    .filter(Boolean)
    .join('\n')
}

/** One line of a log, into the transcript */
function readLine(tool: 'claude' | 'codex', line: string, into: Reading) {
  let event: Record<string, unknown>
  try {
    event = JSON.parse(line) as Record<string, unknown>
  } catch {
    return
  }
  if (tool === 'claude') {
    const message = event.message as { content?: unknown } | undefined
    if (event.type === 'user') {
      if (event.isMeta || event.isCompactSummary) return
      const said = textOf(message?.content, ['text'])
      if (said.trim()) into.say('you', said)
      return
    }
    if (event.type !== 'assistant' || !Array.isArray(message?.content)) return
    for (const block of message.content as Record<string, unknown>[]) {
      if (block.type === 'text' && typeof block.text === 'string')
        into.say('ai', block.text)
      if (block.type === 'tool_use') {
        const steps = toolStep(String(block.name), block.input)
        const skill = claudeSkill(block)
        into.ran(steps, String(block.name), block.input, skill ? [skill] : [])
      }
    }
    return
  }
  const payload = event.payload as Record<string, unknown> | undefined
  if (event.type !== 'response_item' || !payload) return
  if (payload.type === 'message') {
    const role = payload.role
    const said = textOf(payload.content, ['input_text', 'output_text', 'text'])
    // Codex's own context (environment, instructions) is not what you typed
    if (
      role === 'user' &&
      !/^\s*<(environment_context|user_instructions)>/.test(said)
    )
      into.say('you', said)
    else if (role === 'assistant') into.say('ai', said)
    return
  }
  if (
    payload.type === 'function_call' ||
    payload.type === 'local_shell_call' ||
    payload.type === 'custom_tool_call'
  ) {
    const name = String(payload.name ?? 'shell')
    const command = codexCommand(payload)
    const steps =
      command !== undefined ? shellSteps(command) : toolStep(name, undefined)
    into.ran(
      steps,
      name,
      command ?? payload.input,
      command !== undefined ? codexSkills(command) : []
    )
  }
}

class Reading implements Transcript {
  steps: string[] = []
  said: Transcript['said'] = []
  timeline: Moment[] = []

  say(who: 'you' | 'ai', text: string) {
    if (who === 'you' && text.trim() && this.timeline.length < MOMENTS)
      this.timeline.push({
        kind: 'you',
        text: short(text),
        typed: typedSkills(text),
      })
    if (this.said.length < SAID && text.trim())
      this.said.push({ who, text: short(text) })
  }

  ran(steps: string[], name: string, input: unknown, skills: string[] = []) {
    if ((steps.length || skills.length) && this.timeline.length < MOMENTS)
      this.timeline.push({ kind: 'ran', steps, skills })
    for (const step of steps)
      if (!this.steps.includes(step) && this.steps.length < STEPS)
        this.steps.push(step)
    if (this.said.length >= SAID) return
    const what =
      typeof input === 'string'
        ? input
        : input && typeof input === 'object'
          ? String(
              (input as Record<string, unknown>).command ??
                (input as Record<string, unknown>).description ??
                ''
            )
          : ''
    this.said.push({ who: 'ran', text: short(`${name} ${what}`) })
  }
}

/** The most transcripts kept read, the least recently used let go first */
const KEPT = 200

const kept = new Map<
  string,
  { size: number; mtimeMs: number; read: Transcript }
>()

/** A session's log, read (or as read last, when it has not changed) */
export async function readTranscript(
  tool: 'claude' | 'codex',
  file: string
): Promise<Transcript | undefined> {
  const info = await stat(file).catch(() => undefined)
  if (!info) return undefined
  const known = kept.get(file)
  if (known && known.size === info.size && known.mtimeMs === info.mtimeMs) {
    kept.delete(file)
    kept.set(file, known)
    return known.read
  }
  const reading = new Reading()
  const lines = createInterface({
    input: createReadStream(file, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  })
  for await (const line of lines) if (line) readLine(tool, line, reading)
  const read: Transcript = {
    steps: reading.steps,
    said: reading.said,
    timeline: reading.timeline,
  }
  kept.delete(file)
  kept.set(file, { size: info.size, mtimeMs: info.mtimeMs, read })
  while (kept.size > KEPT) kept.delete(kept.keys().next().value as string)
  return read
}
