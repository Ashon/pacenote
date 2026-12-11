import { isSortingStep, sortingOf } from '../../../src/pace/todo.js'
import {
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  readSync,
  statSync,
  type Stats,
} from 'node:fs'
import path from 'node:path'
import { redactSecrets } from '../../../src/broker/redact.js'
import { codexLogSteps } from '../../../src/sessions/codex.js'
import {
  imageOfCodexContent,
  imageOfContent,
} from '../../../src/sessions/images.js'
import { MadeReader } from '../../../src/sessions/made.js'
import { PlanReader } from '../../../src/sessions/plan.js'
import type { MadeThing, SessionPlanStep } from '../../../src/sessions/types.js'
import { codexLogs, head } from '../../../src/tasks/folders.js'
import type {
  SessionItem,
  WorkEntry,
  WorkTool,
} from '../../../src/tasks/types.js'
import { textOf } from './session-index.js'

/**
 * The tools' own session logs, as Pacenote reads them: where the log of a
 * session a task was handed to is, and what it says, as turns and steps for
 * the session's page and the task's log. Pacenote only reads them; each tool
 * keeps its own.
 */

/** A task's work entry that is a session */
export type Session = Extract<WorkEntry, { kind: 'session' }>

/** The id in a Codex log: its session_meta, else the uuid in its name */
function codexSessionId(file: string, text: string): string | undefined {
  for (const line of text.split('\n')) {
    try {
      const event = JSON.parse(line) as {
        type?: string
        payload?: { id?: string }
      }
      if (event.type === 'session_meta' && event.payload?.id)
        return event.payload.id
    } catch {
      // A line cut off at the end of the head
    }
  }
  return /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/.exec(
    file
  )?.[1]
}

/** The Codex session Pacenote opened for an entry: its marker in the log */
export function findCodexSession(
  home: string,
  entry: Session
): string | undefined {
  const marker = `[pacenote-task:${entry.id}]`
  for (const file of codexLogs(home, Date.parse(entry.startedAt))) {
    const text = head(file)
    if (text.includes(marker)) return codexSessionId(file, text)
  }
  return undefined
}

/**
 * The Claude Code session the Claude app started for an entry, once you sent
 * it: its marker in the log. The entry's folder is looked in first (Claude
 * Code names a project's folder after its path), then any written since.
 */
export function findClaudeSession(
  home: string,
  entry: Session
): string | undefined {
  const root = path.join(home, '.claude', 'projects')
  if (!existsSync(root)) return undefined
  const marker = `[pacenote-task:${entry.id}]`
  const since = Date.parse(entry.startedAt) - 60_000
  const own = entry.cwd.replace(/[^a-zA-Z0-9]/g, '-')
  const recent = (file: string) => {
    try {
      return statSync(file).mtimeMs >= since
    } catch {
      return false
    }
  }
  const projects = readdirSync(root)
    .filter((project) => project === own || recent(path.join(root, project)))
    .toSorted((a, b) => Number(b === own) - Number(a === own))
  for (const project of projects) {
    const dir = path.join(root, project)
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      continue
    }
    for (const name of names) {
      const file = path.join(dir, name)
      if (!name.endsWith('.jsonl') || !recent(file)) continue
      if (head(file).includes(marker)) return name.slice(0, -'.jsonl'.length)
    }
  }
  return undefined
}

/**
 * Each session's log file as last found, by home, tool and session (and a
 * Codex session's start, from which its log is looked for): the tools' logs
 * are looked through again only once that file is gone
 */
const foundLogs = new Map<string, string>()

function statOf(file: string): Stats | undefined {
  try {
    return statSync(file, { throwIfNoEntry: false })
  } catch {
    return undefined
  }
}

/** A session's log file and its stat, when the tool kept one */
function logOf(
  home: string,
  entry: Session
): { file: string; stat: Stats } | undefined {
  if (!entry.session) return undefined
  const key = [
    home,
    entry.tool,
    entry.session,
    entry.tool === 'codex' ? entry.startedAt : '',
  ].join('\n')
  const known = foundLogs.get(key)
  const knownStat = known === undefined ? undefined : statOf(known)
  if (known && knownStat) return { file: known, stat: knownStat }
  foundLogs.delete(key)
  const file = findSessionFile(home, entry)
  const stat = file === undefined ? undefined : statOf(file)
  if (!file || !stat) return undefined
  foundLogs.set(key, file)
  return { file, stat }
}

/** A session's log file, when the tool kept one */
export function sessionFile(home: string, entry: Session): string | undefined {
  return logOf(home, entry)?.file
}

/** When a session last wrote to its log */
export function lastActive(home: string, entry: Session): string | undefined {
  return logOf(home, entry)?.stat.mtime.toISOString()
}

/** Looks through the tool's logs for a session's */
function findSessionFile(home: string, entry: Session): string | undefined {
  // opencode keeps its sessions in its service (opencode-sessions.ts)
  if (!entry.session || entry.tool === 'opencode') return undefined
  if (entry.tool === 'claude') {
    const root = path.join(home, '.claude', 'projects')
    if (!existsSync(root)) return undefined
    for (const project of readdirSync(root)) {
      const file = path.join(root, project, `${entry.session}.jsonl`)
      if (existsSync(file)) return file
    }
    return undefined
  }
  return codexLogs(home, Date.parse(entry.startedAt)).find((file) =>
    file.includes(entry.session!)
  )
}

const ITEM_CHARS = 2000
/** The parts of a message that are text, the model's answers among them */
const SAID = ['text', 'input_text', 'output_text']
/** What a step's line reads first: its command, file, search or task */
const STEP_KEYS = [
  'command',
  'file_path',
  'notebook_path',
  'pattern',
  'path',
  'url',
  'query',
  'description',
  'skill',
  'task',
]

/** What a tool step was about, in a line: its command, file or task */
export function stepLine(input: unknown): string {
  if (!input || typeof input !== 'object') return ''
  const value = input as Record<string, unknown>
  // A to-do list: the one under way, else how far along it is
  if (Array.isArray(value.todos)) {
    const todos = value.todos as {
      status?: string
      content?: string
      activeForm?: string
    }[]
    const doing = todos.find((todo) => todo.status === 'in_progress')
    if (doing) return doing.activeForm ?? doing.content ?? ''
    const done = todos.filter((todo) => todo.status === 'completed').length
    return `${done}/${todos.length}`
  }
  const first = STEP_KEYS.map((key) => value[key]).find(
    (item) => typeof item === 'string'
  )
  if (typeof first === 'string') return first
  // Another tool's input: the first thing it says in words, never its JSON
  const said = Object.values(value).find(
    (item) => typeof item === 'string' && item.trim()
  )
  return typeof said === 'string' ? said.slice(0, 200) : ''
}

/**
 * A session's log as turns and steps: Claude Code's transcript or Codex's
 * rollout, the newest 300, secrets redacted, each turn at most `chars` long.
 * Claude Code's own lines (its caveats, a skill's text, a subagent's turns)
 * are left out.
 */
export function readSessionLog(
  file: string,
  tool: WorkTool,
  chars = ITEM_CHARS
): SessionItem[] {
  return readSessionTalk(file, tool, chars).items
}

/**
 * An image of a turn in a session's log, by the turn's line (SessionItem's
 * ref: a Claude Code line's uuid, a Codex line's ordinal or time) and its
 * place among the turn's images: a data: URL for its page, or undefined when
 * the log has no such image
 */
export function readSessionImage(
  file: string,
  ref: string,
  index: number,
  tool: WorkTool = 'claude'
): string | undefined {
  if (!Number.isInteger(index) || index < 0) return undefined
  const marker =
    tool === 'codex'
      ? /^\d+$/.test(ref)
        ? `"ordinal":${ref}`
        : `"timestamp":${JSON.stringify(ref)}`
      : `"uuid":${JSON.stringify(ref)}`
  let found: string | undefined
  let seen = false
  readLines(
    file,
    0,
    (line) => {
      if (seen || !line.includes(marker)) return
      try {
        const event = JSON.parse(line) as Record<string, unknown>
        if (tool === 'codex') {
          const payload = event.payload as Record<string, unknown> | undefined
          if (codexRef(event) !== ref || payload?.type !== 'message') return
          found = imageOfCodexContent(payload.content, index)
          seen = true
          return
        }
        if (event.uuid !== ref) return
        const message = event.message as { content?: unknown } | undefined
        found = imageOfContent(message?.content, index)
        seen = true
      } catch {
        // Not a whole line yet
      }
    },
    true
  )
  return found
}

/** A Codex log line's ref, for an image of its turn: its ordinal, or time */
const codexRef = (event: Record<string, unknown>) =>
  typeof event.ordinal === 'number'
    ? String(event.ordinal)
    : typeof event.timestamp === 'string'
      ? event.timestamp
      : undefined

/** How much of a log is read at a time */
const LOG_CHUNK = 4 * 1024 * 1024
/** The turns and steps a reader keeps at most; it shows the newest 300 */
const ITEMS_KEPT = 2000

/**
 * A log's lines from a byte on, read a piece at a time (a log may be larger
 * than a string can be): each whole line, then where reading stopped, which
 * is after the last newline unless `all`, when a last line with none counts
 */
function readLines(
  file: string,
  from: number,
  each: (line: string) => void,
  all = false
): number {
  const fd = openSync(file, 'r')
  try {
    const chunk = Buffer.allocUnsafe(LOG_CHUNK)
    let rest: Buffer[] = []
    let at = from
    let done = from
    for (;;) {
      const n = readSync(fd, chunk, 0, LOG_CHUNK, at)
      if (n === 0) break
      at += n
      let start = 0
      for (;;) {
        const end = chunk.indexOf(10, start)
        if (end < 0 || end >= n) break
        const piece = chunk.subarray(start, end)
        each(
          rest.length
            ? Buffer.concat([...rest, piece]).toString('utf8')
            : piece.toString('utf8')
        )
        rest = []
        start = end + 1
        done = at - n + start
      }
      if (start < n) rest.push(Buffer.from(chunk.subarray(start, n)))
    }
    if (all && rest.length) {
      each(Buffer.concat(rest).toString('utf8'))
      return at
    }
    return done
  } finally {
    closeSync(fd)
  }
}

type Talk = {
  items: SessionItem[]
  plan?: SessionPlanStep[]
  made?: MadeThing[]
}

/**
 * Reads a session's log line by line into what its page shows (see
 * readSessionTalk), so a log that grew is read from where it was left
 */
class TalkReader {
  private items: SessionItem[] = []
  private readonly plan = new PlanReader()
  private readonly made: MadeReader
  /** Its items by what they made: the last one shows it */
  private readonly madeAt = new Map<string, SessionItem>()
  /** Claude Code's steps by their tool_use id, until each comes back */
  private readonly steps = new Map<string, SessionItem>()

  constructor(
    private readonly tool: WorkTool,
    private readonly chars: number,
    private readonly cwd?: string
  ) {
    this.made = new MadeReader(cwd, existsSync)
  }

  private madeBy(kept: SessionItem | undefined, keys: string[]): void {
    for (const key of keys) {
      const was = this.madeAt.get(key)
      if (was) was.made = was.made?.filter((one) => one !== key)
      if (was?.made?.length === 0) delete was.made
      if (!kept) continue
      kept.made = [...(kept.made ?? []), key]
      this.madeAt.set(key, kept)
    }
  }

  private push(item: SessionItem): SessionItem | undefined {
    const text = redactSecrets(item.text.trim()).slice(0, this.chars)
    if (!text && !item.images) return undefined
    const kept = { ...item, text }
    this.items.push(kept)
    if (this.items.length > ITEMS_KEPT) this.items = this.items.slice(-300)
    return kept
  }

  private step(name: unknown, input: unknown, at?: string) {
    const sorting = isSortingStep(String(name ?? ''))
      ? sortingOf(input)
      : undefined
    return this.push({
      role: 'tool',
      name: String(name ?? ''),
      text: stepLine(input) || String(name ?? ''),
      at,
      ...(sorting ? { sorting } : {}),
    })
  }

  line(line: string): void {
    const { tool, cwd, plan, made, steps } = this
    const push = (item: SessionItem) => this.push(item)
    const step = (name: unknown, input: unknown, at?: string) =>
      this.step(name, input, at)
    const madeBy = (kept: SessionItem | undefined, keys: string[]) =>
      this.madeBy(kept, keys)
    let event: Record<string, unknown>
    try {
      event = JSON.parse(line) as Record<string, unknown>
    } catch {
      return
    }
    const at = typeof event.timestamp === 'string' ? event.timestamp : undefined
    if (tool === 'claude') {
      const message = event.message as
        { role?: string; content?: unknown } | undefined
      if (!message || (event.type !== 'user' && event.type !== 'assistant'))
        return
      if (event.isMeta === true || event.isSidechain === true) return
      let images = 0
      if (Array.isArray(message.content))
        for (const block of message.content as Record<string, unknown>[])
          if (block.type === 'tool_use') {
            const kept = step(block.name, block.input, at)
            if (kept && typeof block.id === 'string') steps.set(block.id, kept)
            const id = typeof block.id === 'string' ? block.id : undefined
            plan.use(String(block.name ?? ''), block.input, id)
            made.use(String(block.name ?? ''), block.input, id)
          } else if (block.type === 'tool_result') {
            const failed = block.is_error === true
            const id = String(block.tool_use_id)
            plan.result(id, event.toolUseResult, failed)
            const key = made.result(
              id,
              event.toolUseResult,
              block.content,
              failed,
              at
            )
            if (key) madeBy(steps.get(id), [key])
            const kept = failed ? steps.get(id) : undefined
            if (kept) kept.failed = true
            steps.delete(id)
          } else if (block.type === 'image') images += 1
      const text = textOf(message.content, SAID)
      if (text || images)
        push({
          role: event.type === 'user' ? 'user' : 'assistant',
          text,
          at,
          ...(images ? { images } : {}),
          ...(images && typeof event.uuid === 'string'
            ? { ref: event.uuid }
            : {}),
          ...(event.isCompactSummary === true ? { compacted: true } : {}),
        })
      return
    }
    // Codex: response_item messages, and its steps: commands as Shell,
    // patches as Edit, from a function call, a custom tool's (its code-mode
    // exec script) or a local shell call (Z8)
    const payload = event.payload as Record<string, unknown> | undefined
    if (event.type !== 'response_item' || !payload) return
    if (payload.type === 'message') {
      const text = textOf(payload.content, SAID)
      // Codex's own context (environment, instructions) is not the session.
      if (/^<(environment_context|user_instructions)>/.test(text.trim())) return
      if (payload.role === 'user' || payload.role === 'assistant') {
        const images =
          payload.role === 'user' && Array.isArray(payload.content)
            ? (payload.content as { type?: string }[]).filter(
                (block) => block?.type === 'input_image'
              ).length
            : 0
        const ref = images ? codexRef(event) : undefined
        const kept = push({
          role: payload.role,
          text,
          at,
          ...(images ? { images } : {}),
          ...(ref ? { ref } : {}),
        })
        if (payload.role === 'assistant') madeBy(kept, made.said(text, at))
      }
      return
    }
    for (const each of codexLogSteps(payload, cwd) ?? [])
      push({
        role: 'tool',
        name: each.name,
        text:
          each.text ||
          (each.input === undefined ? '' : stepLine(each.input)) ||
          each.name,
        at,
      })
  }

  talk(): Talk {
    const left = this.plan.plan()
    const things = this.made.made()
    return {
      items: this.items.slice(-300),
      ...(left ? { plan: left } : {}),
      ...(things.length ? { made: things } : {}),
    }
  }
}

/**
 * A session's log as its page shows it: its turns and steps
 * (readSessionLog), the plan Claude Code keeps while it works, and what it
 * made (on claude.ai, or files in its folder, cwd, a Codex answer linked)
 */
export function readSessionTalk(
  file: string,
  tool: WorkTool,
  chars = ITEM_CHARS,
  cwd?: string
): Talk {
  const reader = new TalkReader(tool, chars, cwd)
  readLines(file, 0, (line) => reader.line(line), true)
  return reader.talk()
}

/**
 * A session's log read as it grows: each read takes only what was written
 * since the last, so a long session's page costs what its newest lines do.
 * A log that shrank or was replaced is read again from its start.
 */
export class SessionTalkFollower {
  private reader: TalkReader
  private at = 0
  private size = -1
  private mtimeMs = 0
  private kept: Talk = { items: [] }

  constructor(
    private readonly file: string,
    private readonly tool: WorkTool,
    private readonly chars = ITEM_CHARS,
    private readonly cwd?: string
  ) {
    this.reader = new TalkReader(tool, chars, cwd)
  }

  read(): Talk {
    const info = statSync(this.file)
    if (info.size === this.size && info.mtimeMs === this.mtimeMs)
      return this.kept
    if (info.size < this.at) {
      this.reader = new TalkReader(this.tool, this.chars, this.cwd)
      this.at = 0
    }
    this.at = readLines(this.file, this.at, (line) => this.reader.line(line))
    this.size = info.size
    this.mtimeMs = info.mtimeMs
    this.kept = this.reader.talk()
    return this.kept
  }
}
