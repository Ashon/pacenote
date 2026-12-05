import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'
import { QUEUED_CHARS } from '../../../src/sessions/sent.js'
import type {
  SessionAsk,
  SessionAskKind,
  SessionLive,
} from '../../../src/sessions/types.js'
import type { TokenUsage } from '../../../src/history/usage.js'
import { MINUTE, SECOND } from '../../../src/time.js'

/**
 * What the sessions Pacenote runs on this Mac share, whichever tool runs
 * them (SessionHost for Claude Code, CodexHost for Codex): one process per
 * session, lines in and out, what you sent queued until the tool reads it,
 * what it does this moment, and its end once it has had nothing to do for a
 * while. What each tool says on its lines is the host's own.
 */

/** A process as a host uses it: Node's, or a stand-in in tests */
export interface HostProcess {
  /** Its process id, as the tool lists it (claude agents) */
  pid?: number
  stdin: Writable | null
  stdout: Readable | null
  stderr: Readable | null
  kill(signal?: NodeJS.Signals): boolean
  on(event: 'exit', listener: (code: number | null) => void): unknown
  on(event: 'error', listener: (error: Error) => void): unknown
}

export interface RunHostOptions {
  /** The tool's command (CLAUDE_BIN, CODEX_BIN) */
  bin: () => string
  /** What it runs with: your environment, with the tools' PATH */
  env: () => NodeJS.ProcessEnv
  warn: (message: string) => void
  /** Something about a session changed: its page and the list read again */
  onChange: (session: string) => void
  /**
   * What it does this moment changed (the answer it writes grew): its page
   * shows it as it is, without reading again; at most every LIVE_MS
   */
  onLive?: (session: string, live: SessionLive) => void
  /** A session asks something: told as a notification when out of sight */
  onAsk?: (session: string, cwd: string, ask: SessionAsk) => void
  /**
   * A session's turn is done, with nothing more you sent left for it: told
   * as a notification when out of sight, with what it did in a line
   */
  onDone?: (session: string, cwd: string, did: string) => void
  /** What a turn spent, for the Overview's tokens per day */
  onSpent?: (session: string, usage: TokenUsage) => void
  /** How long a session with nothing to do keeps running */
  idleMs?: number
  /**
   * How big the session's log is now, by what the host knows it by (logKey):
   * grown since its turn here ended, it was continued somewhere else in the
   * meantime
   */
  logSize?: (key: string) => number | undefined
  /** How long after its turn its log has had all of it written */
  settleMs?: number
  /** Tests stand in for the tool */
  spawn?: (bin: string, args: string[], cwd: string) => HostProcess
}

/** A session Pacenote runs, as the list shows it */
export interface HostedSession {
  session: string
  cwd: string
  /** The name it started with: a task's title, until its log says one */
  name?: string
  busy: boolean
  asks?: SessionAskKind
  startedAt: string
  /** Its process, told apart from another that has the session open */
  pid?: number
}

/** A run as every host keeps it */
export interface Run {
  session: string
  cwd: string
  name?: string
  proc: HostProcess
  live: SessionLive
  /** Its asks, in the order they came, with what answering needs */
  asks: Map<string, { ask: SessionAsk }>
  startedAt: string
  idle?: NodeJS.Timeout
  /** onLive, due once LIVE_MS is up */
  liveSoon?: NodeJS.Timeout
  /** Its log's size once its turn here was all written */
  settled?: number
  settle?: NodeJS.Timeout
  /** You stopped its turn: the turn's end is no error */
  stopping?: boolean
  /** You ended it, or Pacenote is quitting */
  ending?: boolean
  /** The end of what it wrote to stderr, for why it stopped */
  stderr: string
}

/** How long a session with nothing to do keeps running */
const IDLE_MS = 30 * MINUTE
const STDERR_CHARS = 2000
/** How often the answer it writes is told at most, as it grows */
const LIVE_MS = 120
/** How much of the answer it writes is told: its page shows the end */
const DRAFT_CHARS = 12_000
/** How long after its turn the tool may still add to its log */
const SETTLE_MS = 5 * SECOND
/** How long an ended run has to go */
const GONE_MS = 5 * SECOND

export abstract class RunHost<
  H extends Run,
  O extends RunHostOptions = RunHostOptions,
> {
  protected readonly hosted = new Map<string, H>()
  /** Why a session's run stopped short, until you send it something again */
  protected readonly failed = new Map<string, string>()
  /** The tool's name, for why a run stopped */
  protected abstract readonly tool: string

  constructor(protected readonly options: O) {}

  /** A line the tool wrote */
  protected abstract read(h: H, line: string): void
  /** Its process went, with why when it stopped short */
  protected abstract gone(h: H, error: string | undefined): void
  /** Takes the run off the list, its timers cleared (clearTimers) */
  protected abstract forget(h: H): void
  /** What options.logSize knows its log by, once there is one */
  protected abstract logKey(h: H): string | undefined

  /** The session as Pacenote runs it; why its run failed; or none */
  get(session: string): SessionLive | undefined {
    const h = this.hosted.get(session)
    if (h) return { ...h.live }
    const error = this.failed.get(session)
    return error ? { busy: false, error } : undefined
  }

  has(session: string): boolean {
    return this.hosted.has(session)
  }

  list(): HostedSession[] {
    return [...this.hosted.values()].map((h) => ({
      session: h.session,
      cwd: h.cwd,
      ...(h.name ? { name: h.name } : {}),
      busy: h.live.busy,
      ...(h.live.ask ? { asks: h.live.ask.kind } : {}),
      startedAt: h.startedAt,
      ...(h.proc.pid ? { pid: h.proc.pid } : {}),
    }))
  }

  /** How many are on a turn: Pacenote asks before it quits on one */
  working(): number {
    return [...this.hosted.values()].filter((h) => h.live.busy).length
  }

  /**
   * Ends its run: the conversation stays in the tool's own log, to resume
   * anywhere
   */
  end(session: string): void {
    const h = this.hosted.get(session)
    if (h) this.kill(h)
  }

  /** Ends them all: Pacenote is quitting */
  endAll(): void {
    for (const session of [...this.hosted.keys()]) this.end(session)
  }

  /** Starts the tool in the folder; throws when it cannot */
  protected launch(args: string[], cwd: string): HostProcess {
    return this.options.spawn
      ? this.options.spawn(this.options.bin(), args, cwd)
      : spawn(this.options.bin(), args, {
          cwd,
          env: this.options.env(),
          stdio: ['pipe', 'pipe', 'pipe'],
        })
  }

  /** Reads its lines, keeps the end of its stderr, and hears it go */
  protected wire(h: H): void {
    const { proc } = h
    proc.stdin?.on('error', () => {
      // It went: its exit says why
    })
    if (proc.stdout)
      createInterface({ input: proc.stdout }).on('line', (line) =>
        this.read(h, line)
      )
    proc.stderr?.on('data', (chunk: Buffer) => {
      h.stderr = (h.stderr + String(chunk)).slice(-STDERR_CHARS)
    })
    proc.on('error', (error) => this.gone(h, error.message))
    proc.on('exit', (code) =>
      this.gone(
        h,
        code
          ? lastLine(h.stderr) || `${this.tool} stopped (${code}).`
          : undefined
      )
    )
  }

  /** What you sent waits as queued until the tool tells it read it */
  protected queue(h: H, text: string, images = 0): void {
    h.live.queued = [
      ...(h.live.queued ?? []),
      {
        text: text.slice(0, QUEUED_CHARS),
        at: new Date().toISOString(),
        ...(images ? { images } : {}),
      },
    ]
  }

  /** Something you sent, told back as the tool reads it: no longer queued */
  protected unqueue(h: H, said: string): void {
    const queued = h.live.queued ?? []
    const text = said.slice(0, QUEUED_CHARS)
    const at = queued.findIndex((sent) => sent.text === text)
    const left = queued.filter((_, index) => index !== (at < 0 ? 0 : at))
    h.live.queued = left.length ? left : undefined
    this.options.onChange(h.session)
  }

  /** You typed to it: it is on a turn from now */
  protected typed(h: H): void {
    clearTimeout(h.idle)
    clearTimeout(h.settle)
    h.settled = undefined
    if (!h.live.busy) h.live.since = new Date().toISOString()
    h.live.busy = true
    h.live.error = undefined
    this.options.onChange(h.session)
  }

  /** It asks something: on its page, and told when out of sight */
  protected asking(h: H, ask: SessionAsk): void {
    h.live.ask ??= ask
    this.options.onChange(h.session)
    this.options.onAsk?.(h.session, h.cwd, ask)
  }

  /** The ask its page shows: the oldest still unanswered */
  protected nextAsk(h: H): void {
    h.live.ask = h.asks.values().next().value?.ask
  }

  /** The answer it writes grew */
  protected draft(h: H, delta: string): void {
    h.live.doing = 'writing'
    h.live.draft = ((h.live.draft ?? '') + delta).slice(-DRAFT_CHARS)
    this.liveSoon(h)
  }

  /** Its turn is over: nothing it does this moment, nothing it asks */
  protected rest(h: H): void {
    h.live.busy = false
    h.live.step = undefined
    h.live.doing = undefined
    h.live.draft = undefined
    h.live.since = undefined
    clearTimeout(h.liveSoon)
    h.liveSoon = undefined
    h.asks.clear()
    h.live.ask = undefined
  }

  /** After its turn: it ends once idle, and its log's size is kept */
  protected rested(h: H): void {
    h.stopping = false
    this.idleEnd(h)
    this.settleSoon(h)
    this.options.onChange(h.session)
  }

  /**
   * Keeps its log's size once the tool has written all of its turn: a log
   * that grew past it was continued somewhere else
   */
  private settleSoon(h: H): void {
    clearTimeout(h.settle)
    h.settled = undefined
    const key = this.logKey(h)
    if (!this.options.logSize || !key) return
    h.settle = setTimeout(() => {
      h.settled = this.options.logSize?.(key)
    }, this.options.settleMs ?? SETTLE_MS)
    h.settle.unref?.()
  }

  /** Continued somewhere else since its turn here, while it rested */
  protected movedOn(h: H): boolean {
    const key = this.logKey(h)
    if (h.live.busy || h.live.ask || h.settled === undefined || !key)
      return false
    const size = this.options.logSize?.(key)
    return size !== undefined && size !== h.settled
  }

  /** Ends its run and waits for it to go, so it writes no more to its log */
  protected ended(h: H): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, GONE_MS)
      h.proc.on('exit', () => {
        clearTimeout(timer)
        resolve()
      })
      this.kill(h)
    })
  }

  /** Tells what it does this moment, at most every LIVE_MS */
  private liveSoon(h: H): void {
    if (h.liveSoon || !this.options.onLive) return
    h.liveSoon = setTimeout(() => {
      h.liveSoon = undefined
      if (this.hosted.get(h.session) === h)
        this.options.onLive?.(h.session, { ...h.live })
    }, LIVE_MS)
    h.liveSoon.unref?.()
  }

  /** Ends it once it has had nothing to do for a while */
  private idleEnd(h: H): void {
    clearTimeout(h.idle)
    h.idle = setTimeout(() => {
      if (!h.live.busy && !h.live.ask) this.end(h.session)
    }, this.options.idleMs ?? IDLE_MS)
    h.idle.unref?.()
  }

  /** Ends this run, whether or not it is the one its session is known by */
  protected kill(h: H): void {
    h.ending = true
    h.proc.stdin?.end()
    h.proc.kill('SIGTERM')
    this.forget(h)
  }

  protected clearTimers(h: H): void {
    clearTimeout(h.idle)
    clearTimeout(h.liveSoon)
    clearTimeout(h.settle)
  }
}

/** The first line said, for a notification */
export const firstLine = (text: string) =>
  text
    .trim()
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
    ?.slice(0, 200) ?? ''

const lastLine = (text: string) =>
  text
    .trim()
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .pop()
