import { randomUUID } from 'node:crypto'
import {
  answerLine,
  askOf,
  type CanUseTool,
  contextOf,
  hostArgs,
  type HostLimits,
  type HostStart,
  interruptLine,
  isSessionMode,
  modeLine,
  refuseLine,
  userLine,
} from '../../../src/sessions/live.js'
import type { SessionImage } from '../../../src/sessions/images.js'
import type { SessionAsk, SessionMode } from '../../../src/sessions/types.js'
import { turnSpend } from '../../../src/history/spent.js'
import { SECOND } from '../../../src/time.js'
import { stepLine } from './session-log.js'
import {
  firstLine,
  type HostProcess,
  type Run,
  RunHost,
  type RunHostOptions,
} from './run-host.js'

/**
 * The Claude Code sessions Pacenote runs on this Mac (V2): each is the
 * installed claude, with your own sign-in, resuming the session's own
 * conversation (claude -p --resume, stream-json in and out) or starting a new
 * one with the id Pacenote gives it (--session-id, V5), so what you type
 * on its page goes to it and its asks come back to be answered there. Claude
 * Code keeps the conversation in its own log, as for any session; Pacenote
 * keeps nothing of it. A session runs while Pacenote does, the window closed
 * or not, until you end it or it has had nothing to do for a while.
 *
 * One conversation, typed into in one place at a time: Claude Code lets two
 * processes write one session, and then each goes on from what it knew, so
 * the conversation splits in two. Pacenote lets go of a session another place
 * opens while it rests (letGo), and one continued somewhere else since its
 * turn here resumes again from its log before what you type goes to it.
 */

export interface SessionHostOptions extends RunHostOptions {
  /** How long a copy has to say its id (tests) */
  namedMs?: number
  /**
   * What a session in this folder runs with beyond the usual, every time it
   * starts or resumes: Pace's on Todo (src/pace/session.ts)
   */
  limits?: (cwd: string) => HostLimits | undefined
}

interface Hosted extends Run {
  /** Its id: the copy's own once Claude Code names it */
  session: string
  asks: Map<string, { ask: SessionAsk; request: CanUseTool }>
  /** A copy's id, once Claude Code names it */
  named?: (session: string) => void
  /** What Claude Code says its turn did, in a line, as the turn ends */
  did?: string
  /**
   * It told back something you sent: what is still queued at a turn's end
   * waits for its next. One that never does read it all (an older Claude Code)
   */
  replays?: boolean
}

/** How long a copy has to say its id */
const NAMED_MS = 60 * SECOND

export class SessionHost extends RunHost<Hosted, SessionHostOptions> {
  protected readonly tool = 'Claude Code'

  /** Claude Code's log is known by its session's id */
  protected logKey(h: Hosted): string {
    return h.session
  }

  /**
   * Sends it what you typed, running it here first when it is not: it reads
   * it once the step it is on is done
   */
  async send(
    session: string,
    cwd: string,
    text: string,
    images: readonly SessionImage[] = []
  ): Promise<{ error?: string }> {
    let running = this.hosted.get(session)
    let mode: SessionMode | undefined
    // Continued somewhere else since its turn here: what it knows is behind,
    // so it resumes again from its log as it is now, asking as it did
    if (running && this.movedOn(running)) {
      mode = isSessionMode(running.live.mode) ? running.live.mode : undefined
      await this.ended(running)
      // Another send may have run it again while this one waited
      running = this.hosted.get(session)
    }
    const h =
      running ??
      this.start(session, cwd, { kind: 'resume', ...(mode ? { mode } : {}) })
    if ('error' in h) return h
    if (mode) h.live.mode = mode
    return this.write(h, userLine(text, images), true, text, images.length)
  }

  /**
   * Lets go of it while it rests, for another place that opened it: one
   * place types into a conversation at a time. Not while it is on a turn or
   * asks something
   */
  letGo(session: string): boolean {
    const h = this.hosted.get(session)
    if (!h || h.live.busy || h.live.ask) return false
    this.kill(h)
    return true
  }

  /**
   * Starts a new session with the id given, in the folder, and sends it its
   * first message (V5): a task's, for one started from Todo
   */
  begin(
    session: string,
    cwd: string,
    text: string,
    options: { name?: string; mode?: SessionMode } = {}
  ): { error?: string } {
    if (this.hosted.has(session)) return { error: 'taken' }
    const h = this.start(session, cwd, { kind: 'new', ...options })
    if ('error' in h) return h
    if (options.mode) h.live.mode = options.mode
    return this.write(h, userLine(text), true, text)
  }

  /**
   * Continues a session open elsewhere in a copy run here (--fork-session):
   * the copy's id, once Claude Code names it
   */
  async copy(
    session: string,
    cwd: string,
    text: string
  ): Promise<{ session?: string; error?: string }> {
    const h = this.start(session, cwd, { kind: 'copy' })
    if ('error' in h) return h
    const named = new Promise<string | undefined>((resolve) => {
      const timer = setTimeout(
        () => resolve(undefined),
        this.options.namedMs ?? NAMED_MS
      )
      h.named = (id) => {
        clearTimeout(timer)
        resolve(id)
      }
    })
    const wrote = this.write(h, userLine(text), true, text)
    if (wrote.error) {
      h.named?.('')
      this.kill(h)
      return wrote
    }
    const id = await named
    if (!id) {
      // The copy itself, not the session it copies, which may run here too
      this.kill(h)
      return { error: this.failed.get(session) ?? 'Claude Code did not start.' }
    }
    return { session: id }
  }

  /** Your answer to what it asks; deny's message is what it reads why */
  answer(
    session: string,
    ask: string,
    answer: 'allow' | 'always' | 'deny',
    message?: string
  ): { error?: string } {
    const h = this.hosted.get(session)
    const asked = h?.asks.get(ask)
    if (!h || !asked) return { error: 'gone' }
    h.asks.delete(ask)
    this.nextAsk(h)
    const wrote = this.write(
      h,
      answerLine(ask, asked.request, answer, message),
      false
    )
    this.options.onChange(h.session)
    return wrote
  }

  /** Stops the turn it is on; it keeps running, for what you say next */
  stop(session: string): { error?: string } {
    const h = this.hosted.get(session)
    if (!h) return { error: 'gone' }
    if (!h.live.busy) return {}
    h.stopping = true
    return this.write(h, interruptLine(randomUUID()), false)
  }

  /** Changes how it asks before it acts */
  setMode(session: string, mode: SessionMode): { error?: string } {
    const h = this.hosted.get(session)
    if (!h) return { error: 'gone' }
    h.live.mode = mode
    this.options.onChange(h.session)
    return this.write(h, modeLine(randomUUID(), mode), false)
  }

  private start(
    session: string,
    cwd: string,
    start: HostStart
  ): Hosted | { error: string } {
    this.failed.delete(session)
    let proc: HostProcess
    try {
      proc = this.launch(
        hostArgs(session, start, this.options.limits?.(cwd)),
        cwd
      )
    } catch (error) {
      return { error: (error as Error).message }
    }
    const h: Hosted = {
      session,
      cwd,
      ...(start.kind === 'new' && start.name ? { name: start.name } : {}),
      proc,
      live: { busy: false },
      asks: new Map(),
      startedAt: new Date().toISOString(),
      stderr: '',
    }
    // A copy is known by its own id once Claude Code names it
    if (start.kind !== 'copy') this.hosted.set(session, h)
    this.wire(h)
    return h
  }

  /**
   * Writes a line to it; one you typed (said) waits as queued until Claude
   * Code reads it and tells it back (--replay-user-messages)
   */
  private write(
    h: Hosted,
    line: string,
    typed: boolean,
    said?: string,
    images = 0
  ): { error?: string } {
    if (!h.proc.stdin?.writable) return { error: 'gone' }
    h.proc.stdin.write(line)
    if (said !== undefined) this.queue(h, said, images)
    if (typed) this.typed(h)
    return {}
  }

  protected read(h: Hosted, raw: string): void {
    let event: Record<string, unknown>
    try {
      event = JSON.parse(raw) as Record<string, unknown>
    } catch {
      return
    }
    switch (event.type) {
      case 'system':
        if (event.subtype === 'init') {
          const id = event.session_id
          if (typeof id === 'string' && !this.hosted.has(id)) {
            // A copy, named: from now on known by its own id
            this.hosted.delete(h.session)
            h.session = id
            this.hosted.set(id, h)
            h.named?.(id)
            h.named = undefined
          }
          if (typeof event.permissionMode === 'string')
            h.live.mode = event.permissionMode
          if (typeof event.model === 'string') h.live.model = event.model
          h.live.busy = true
          h.live.since ??= new Date().toISOString()
          this.options.onChange(h.session)
        } else if (
          event.subtype === 'status' &&
          typeof event.permissionMode === 'string'
        ) {
          h.live.mode = event.permissionMode
          this.options.onChange(h.session)
        } else if (
          event.subtype === 'post_turn_summary' &&
          typeof event.status_detail === 'string'
        )
          h.did = event.status_detail
        return
      case 'assistant': {
        const content = (event.message as { content?: unknown } | undefined)
          ?.content
        if (!Array.isArray(content)) return
        for (const block of content as Record<string, unknown>[])
          if (block.type === 'tool_use') {
            h.live.step = {
              name: String(block.name ?? ''),
              text: stepLine(block.input),
            }
            h.live.doing = 'tool'
          } else if (block.type === 'text') {
            // Written in full: its log has it from now on
            h.live.step = undefined
            h.live.draft = undefined
            h.live.doing = undefined
          }
        h.live.busy = true
        this.options.onChange(h.session)
        return
      }
      case 'user':
        // What you sent, read now: no longer queued
        if (event.isReplay === true) {
          this.taken(h, event)
          return
        }
        // A step came back: on to the next
        if (h.live.doing === 'tool') {
          h.live.doing = undefined
          h.live.step = undefined
          this.options.onChange(h.session)
        }
        return
      case 'stream_event':
        this.streamed(h, event.event as Record<string, unknown> | undefined)
        return
      case 'control_request': {
        const id = event.request_id
        const request = event.request as { subtype?: string } | undefined
        if (typeof id !== 'string') return
        if (request?.subtype !== 'can_use_tool') {
          h.proc.stdin?.write(
            refuseLine(id, `Pacenote does not answer ${request?.subtype}.`)
          )
          return
        }
        const ask = askOf(id, request as CanUseTool, new Date().toISOString())
        h.asks.set(id, { ask, request: request as CanUseTool })
        this.asking(h, ask)
        return
      }
      case 'result': {
        this.rest(h)
        h.live.error =
          event.is_error && !h.stopping
            ? typeof event.result === 'string' && event.result
              ? event.result
              : String(event.subtype ?? 'error')
            : undefined
        const context = contextOf(event, h.live.model)
        if (context) h.live.context = context
        const spent = turnSpend(event)
        if (spent) this.options.onSpent?.(h.session, spent)
        if (!h.replays) h.live.queued = undefined
        // Done, with nothing you sent left for it to read
        if (!h.live.error && !h.stopping && !h.live.queued?.length)
          this.options.onDone?.(
            h.session,
            h.cwd,
            sentence(
              h.did ??
                (typeof event.result === 'string'
                  ? firstLine(event.result)
                  : '')
            )
          )
        h.did = undefined
        this.rested(h)
        return
      }
    }
  }

  /** Something you sent, told back as Claude Code reads it */
  private taken(h: Hosted, event: Record<string, unknown>): void {
    h.replays = true
    const content = (event.message as { content?: unknown } | undefined)
      ?.content
    // What you typed, after the images sent with it
    this.unqueue(
      h,
      typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? (content as { type?: string; text?: string }[])
              .filter((block) => block?.type === 'text')
              .map((block) => block.text ?? '')
              .join('\n')
          : ''
    )
  }

  /**
   * What the answer it writes says so far, and what it does this moment
   * (claude --include-partial-messages)
   */
  private streamed(
    h: Hosted,
    event: Record<string, unknown> | undefined
  ): void {
    if (!h.live.busy) return
    if (event?.type === 'content_block_start') {
      const block = event.content_block as Record<string, unknown> | undefined
      if (block?.type === 'thinking' || block?.type === 'redacted_thinking')
        h.live.doing = 'thinking'
      else if (block?.type === 'text') {
        h.live.doing = 'writing'
        h.live.draft = ''
      } else if (block?.type === 'tool_use') {
        h.live.doing = 'tool'
        h.live.step = { name: String(block.name ?? ''), text: '' }
      } else return
      this.options.onChange(h.session)
      return
    }
    if (event?.type !== 'content_block_delta') return
    const delta = event.delta as { type?: string; text?: unknown } | undefined
    if (delta?.type !== 'text_delta' || typeof delta.text !== 'string') return
    this.draft(h, delta.text)
  }

  protected gone(h: Hosted, error: string | undefined): void {
    if (this.hosted.get(h.session) !== h && !h.named) return
    if (error && !h.ending) {
      this.options.warn(`A session Pacenote ran stopped: ${error}`)
      this.failed.set(h.session, error)
    }
    h.named?.('')
    this.forget(h)
  }

  protected forget(h: Hosted): void {
    this.clearTimers(h)
    if (this.hosted.get(h.session) === h) this.hosted.delete(h.session)
    this.options.onChange(h.session)
  }
}

/** Claude Code's summary as a sentence, with a capital to start */
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
