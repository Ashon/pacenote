import { shell } from 'electron'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { getLocale, localized } from '../../../../src/i18n/locale.js'
import {
  makePaceFolder,
  paceFirstMessage,
  paceName,
} from '../../../../src/pace/todo.js'
import { checkCli, olderThan } from '../../../../src/reasoners/host-check.js'
import { hostEnv } from '../../../../src/sandbox/host.js'
import { runProcess } from '../../../../src/sandbox/process.js'
import {
  CODEX_SESSIONS_MIN_VERSION,
  isCodexMode,
} from '../../../../src/sessions/codex.js'
import { cleanMessage } from '../../../../src/sessions/images.js'
import { SESSION_MODES } from '../../../../src/sessions/live.js'
import type {
  CodexMode,
  HostTool,
  MadeThing,
  SessionMode,
  SessionRow,
  SessionTalk,
  SessionTools,
} from '../../../../src/sessions/types.js'
import { CLI_NAMES } from '../../../../src/tasks/own-ai.js'
import { saveRepo } from '../../../../src/tasks/folders.js'
import { skillLine, withSkillLine } from '../../../../src/skills/offer.js'
import {
  readUses,
  recordOffer,
  sessionKey,
  sessionSkills,
} from '../../../../src/skills/uses-file.js'
import { skillsFor } from '../../../../src/skills/uses.js'
import { allTaskViews } from '../../../../src/tasks/store.js'
import type { TaskView } from '../../../../src/tasks/types.js'
import { samePath } from '../../../../src/sessions/view.js'
import { addWork, readWork } from '../../../../src/tasks/work.js'
import { codexThreadLink, openLink } from '../handoff.js'
import { readSessionImage } from '../session-log.js'
import { text } from '../main.text.js'
import type { Desktop } from './context.js'
import type { Ipc } from './gate.js'
import {
  hostedOf,
  noSuchSession,
  sessionRows,
  type SessionsDeps,
} from './session-rows.js'
import { registerSessionLinksIpc } from './sessions-links.js'
import { registerOtherSessionsIpc } from './sessions-others.js'
import { registerSessionWrapIpc } from './sessions-wrap.js'
import { planChain } from './plan-chain.js'

const run = promisify(execFile)

/** Opening a session in the Claude app: claude --desktop --resume */
const OPEN_TIMEOUT_MS = 20_000
/** How long what Codex can do here is kept, for the new session page */
const TOOLS_MS = 30_000
/** What you type to a session, at most */
const MESSAGE_CHARS = 20_000
/** A new session's first message, at most: a task's, with what came before */
const FIRST_CHARS = 60_000
/** A new session's name in Claude Code's lists, at most */
const NAME_CHARS = 80
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/**
 * Where a session open now moves from to Pacenote while it rests: not
 * claude.ai's (claude remote-control), which runs it for the web
 */
const MOVES_FROM = new Set<SessionRow['where']>(['claude-app', 'terminal'])

/**
 * Sessions: the Claude Code and Codex sessions on this Mac, where each runs
 * and whether it waits for you (src/sessions), and opening one where it runs.
 * The window and your own devices (a phone, an iPad) use them, the device
 * over its sealed channel (src/macs/asks.ts): you talk there to a session
 * this Mac runs. Your other Macs read them too (MAC_ASKS), to list them and
 * show one's page there, and the window here reads theirs. Opening one in its
 * terminal or app is the window's alone.
 */
export function registerSessionsIpc(
  ipc: Ipc,
  desktop: Desktop,
  deps: SessionsDeps
): void {
  const { dataDir, settings, toolPath, cliBins, log } = desktop
  const { openSessions, host, codex, todo, otherMacs } = deps
  const noSuch = noSuchSession
  const rows = sessionRows(desktop, deps)

  ipc.handleDenying(
    'pacenote:sessions:view',
    () => null,
    () =>
      rows.view().catch((error: Error) => {
        log.warn(`Could not read the sessions on this Mac: ${error.message}`)
        throw error
      })
  )

  registerOtherSessionsIpc(ipc, desktop, otherMacs)

  /** Opens a session where it runs; an { error } when it cannot */
  ipc.windowOnly('pacenote:sessions:open', noSuch, async (id) => {
    const t = localized(text)
    const row = typeof id === 'string' ? rows.shown(id) : undefined
    // Nothing runs one resting: its page is where it goes on
    if (!row || row.state === 'ended' || row.resting)
      return { error: t.noSuchSession }
    try {
      if (row.tool === 'codex') {
        if (!todo.hasApp('codex')) return { error: t.noSuchSession }
        await openLink(codexThreadLink(row.session))
      } else if (row.where === 'claude-app')
        await run(cliBins().claude, ['--desktop', '--resume', row.session], {
          cwd: row.cwd,
          env: { ...process.env, PATH: toolPath() },
          timeout: OPEN_TIMEOUT_MS,
        })
      else if (row.where === 'web') await openLink('https://claude.ai/code')
      else if (rows.shownIn(row.id)?.app)
        await openLink(rows.shownIn(row.id)!.app!)
      else return { error: t.noSuchSession }
      return {}
    } catch (error) {
      log.warn(`Could not open the session: ${(error as Error).message}`)
      return { error: (error as Error).message.split('\n')[0] }
    }
  })

  const { linkTo } = registerSessionLinksIpc(ipc, desktop, deps, rows)

  /**
   * Where you type to a session: here, for one Pacenote runs or that runs
   * nowhere now (ended, or resting: its run let go or its terminal closed);
   * here too for one resting in the Claude app or a terminal,
   * which moves here as you send (move); where it is open, while it works
   * there or for claude.ai; or in Codex, for one the Codex app or a terminal
   * runs (Z7), while one Pacenote ran continues here
   */
  const typeIn = (row: SessionRow): SessionTalk['typeIn'] =>
    row.tool === 'codex'
      ? row.where === 'pacenote' || codex.has(row.session)
        ? 'here'
        : 'codex'
      : row.tool !== 'claude'
        ? 'codex'
        : row.where === 'pacenote' ||
            row.state === 'ended' ||
            row.resting ||
            host.has(row.session)
          ? 'here'
          : MOVES_FROM.has(row.where) &&
              row.state !== 'working' &&
              !row.background
            ? 'move'
            : 'elsewhere'

  /**
   * Moves a session resting in the Claude app or a terminal here: its process
   * there ends, so one place types into it and the conversation stays one.
   * The Claude app resumes it again once you type there; a terminal's closes.
   * One Pacenote runs moves too, when it was opened there since; one Claude
   * Code cannot list goes on here, unless it is known open there (open)
   */
  const moveHere = async (
    session: string,
    open: boolean
  ): Promise<{ error?: string }> => {
    const t = localized(text)
    const there = rows
      .elsewhere(await openSessions.list(Date.now(), { fresh: true }))
      ?.filter((agent) => agent.session === session)
    if (!there) return open ? { error: t.sessionOpenThere } : {}
    if (there.some((agent) => agent.busy))
      return { error: t.sessionWorkingThere }
    // Its process going takes its background tasks with it
    if (there.some((agent) => agent.background))
      return { error: t.sessionBackgroundThere }
    for (const agent of there) {
      if (!MOVES_FROM.has(agent.where) || agent.pid === undefined)
        return { error: t.sessionOpenThere }
      if (!(await openSessions.end(agent.pid, agent.where)))
        return { error: t.sessionNotMoved }
    }
    return {}
  }

  /**
   * A session's page: its conversation from its tool's own log, read again
   * as it grows, and how Pacenote runs it
   */
  ipc.handleDenying(
    'pacenote:sessions:talk',
    () => null,
    async (id): Promise<SessionTalk | null> => {
      let row = await rows.rowOf(id)
      // Moved here (or let go) since the list was last read: its row as it
      // is now, so the page says where it runs. One resting runs nowhere.
      if (
        (row?.tool === 'claude' &&
          host.has(row.session) !==
            (row.where === 'pacenote' && !row.resting)) ||
        (row?.tool === 'codex' &&
          codex.has(row.session) &&
          row.where !== 'pacenote')
      ) {
        await rows.refresh()
        row = rows.shown(row.id) ?? row
      }
      if (!row || row.tool === 'opencode') return null
      const group = rows.shownIn(row.id)?.group
      const live = rows.liveOf(row)
      // How it used your skills, as last read; read over for next time
      void deps.skillUses?.refresh()
      const skills = sessionSkills(readUses(dataDir), row.tool, row.session)
      const talk = {
        row,
        ...(skills.length ? { skills } : {}),
        ...(group ? { group } : {}),
        typeIn: typeIn(row),
        ...(live ? { live } : {}),
      }
      const file = rows.logOf(row)
      // A Codex session just started writes its log once its turn is under way
      if (!file && row.tool === 'codex' && codex.has(row.session))
        return { ...talk, items: [] }
      if (!file)
        return {
          ...talk,
          items: [],
          error: localized(text).noSessionLog(CLI_NAMES[row.tool]),
        }
      try {
        return { ...talk, ...rows.readLog(file, row) }
      } catch (error) {
        return { ...talk, items: [], error: (error as Error).message }
      }
    }
  )

  /**
   * Opens a file a session's answer linked (A2, A6) in the Mac's app for it,
   * or shows it in Finder: only one its log names, in its folder, still there
   */
  ipc.handleDenying(
    'pacenote:sessions:openMade',
    () => ({ error: localized(text).noSuchFile }),
    async (id, key, how) => {
      const t = localized(text)
      const row = await rows.rowOf(id)
      const file = row && rows.logOf(row)
      if (!row || !file || typeof key !== 'string')
        return { error: t.noSuchFile }
      let made: MadeThing[] | undefined
      try {
        made = rows.readLog(file, row).made
      } catch {
        return { error: t.noSuchFile }
      }
      const thing = made?.find((one) => one.kind === 'file' && one.key === key)
      if (!thing?.path || !existsSync(thing.path))
        return { error: t.noSuchFile }
      if (how === 'show') {
        shell.showItemInFolder(thing.path)
        return {}
      }
      const error = await shell.openPath(thing.path)
      return error ? { error } : {}
    }
  )

  /**
   * A session you type to here, what you typed and the images you sent with
   * it (src/sessions/images.ts): Claude Code's, or a Codex session Pacenote
   * runs
   */
  const typedTo = async (id: unknown, message: unknown) => {
    const t = localized(text)
    const row = await rows.rowOf(id)
    if (!row) return { error: t.noSuchSession }
    if (
      row.tool !== 'claude' &&
      !(row.tool === 'codex' && typeIn(row) === 'here')
    )
      return { error: t.sessionOnlyClaude }
    const sent = cleanMessage(message)
    if ('refused' in sent) return { error: t.imagesRefused }
    const said = sent.text.trim()
    if (!said && !sent.images.length) return { error: t.emptyMessage }
    return { row, said: said.slice(0, MESSAGE_CHARS), images: sent.images }
  }

  /**
   * Sends a session what you typed: Pacenote runs it from then on, unless it
   * is open somewhere else, where you type instead
   */
  ipc.handleDenying('pacenote:sessions:send', noSuch, async (id, message) => {
    const to = await typedTo(id, message)
    if ('error' in to) return to
    if (to.row.tool === 'codex') {
      const sent = await codex.send(
        to.row.session,
        to.row.cwd,
        to.said,
        to.images
      )
      return sent.error ? { error: localized(text).sessionNotHere } : {}
    }
    const where = typeIn(to.row)
    if (where !== 'here' && where !== 'move')
      return {
        error:
          to.row.background && MOVES_FROM.has(to.row.where)
            ? localized(text).sessionBackgroundThere
            : localized(text).sessionOpenThere,
      }
    // Open somewhere else as well: it moves here, the place you type in
    const moved = await moveHere(to.row.session, where === 'move')
    if (moved.error) return moved
    const sent = await host.send(to.row.session, to.row.cwd, to.said, to.images)
    return sent.error ? { error: localized(text).sessionNotHere } : {}
  })

  /**
   * An image sent with a turn of a Claude Code session, from its log: a
   * data: URL for its page (SessionItem's ref, and its place in the turn)
   */
  ipc.handleDenying(
    'pacenote:sessions:image',
    () => null,
    async (id, ref, index): Promise<string | null> => {
      if (typeof ref !== 'string' || typeof index !== 'number') return null
      const row = await rows.rowOf(id)
      if (row?.tool !== 'claude' && row?.tool !== 'codex') return null
      const file = rows.logOf(row)
      if (!file) return null
      try {
        return readSessionImage(file, ref, index, row.tool) ?? null
      } catch {
        return null
      }
    }
  )

  /**
   * Continues a session open somewhere else in a copy Pacenote runs, with
   * what you typed; the copy is the same task's work
   */
  ipc.handleDenying('pacenote:sessions:copy', noSuch, async (id, message) => {
    const to = await typedTo(id, message)
    if ('error' in to) return to
    if (to.row.tool !== 'claude')
      return { error: localized(text).sessionOnlyClaude }
    const copy = await host.copy(to.row.session, to.row.cwd, to.said)
    if (!copy.session) return { error: copy.error }
    if (to.row.task)
      linkTo(
        {
          ...to.row,
          session: copy.session,
          startedAt: new Date().toISOString(),
        },
        to.row.task.id
      )
    // The copy is listed from the next read on
    rows.forget(`claude:${copy.session}`)
    return { id: `claude:${copy.session}` }
  })

  const done = (result: { error?: string }) =>
    result.error ? { error: localized(text).sessionNotHere } : {}

  /**
   * Starts a new session here (V5), in the folder, with its first message:
   * Claude Code's, or Codex's (Z1). For a task, from Todo's Continue, it is
   * the task's work, its folder kept for its repository, and named after it.
   * Its page's id.
   */
  /** Of the skills you kept, the ones that still fit the task in the tool */
  const keptSkills = (task: TaskView, tool: HostTool, kept: unknown) => {
    if (!Array.isArray(kept) || !kept.length) return []
    try {
      return skillsFor({ dataDir, home: homedir() }, task, tool)
        .filter((skill) => kept.includes(skill.name))
        .map(({ name, version }) => ({ name, version }))
    } catch {
      return []
    }
  }
  ipc.handleDenying('pacenote:sessions:start', noSuch, async (how) => {
    const t = localized(text)
    const {
      tool: asked,
      task: taskId,
      folder,
      message,
      mode,
      marker,
      skills: kept,
    } = (how ?? {}) as Record<string, unknown>
    if (settings.effectiveEnv().TASKS_LINK_SESSIONS !== 'on')
      return { error: t.sessionsOff }
    if (asked !== undefined && asked !== 'claude' && asked !== 'codex')
      return { error: t.noSuchSession }
    const tool: HostTool = asked ?? 'claude'
    if (
      typeof folder !== 'string' ||
      !path.isAbsolute(folder) ||
      !existsSync(folder) ||
      !statSync(folder).isDirectory()
    )
      return { error: t.chooseFolderFirst }
    // Listed only where your work is, as any session
    if (!rows.yours(folder)) return { error: t.notYourFolder }
    const typed = typeof message === 'string' ? message.trim() : ''
    if (!typed) return { error: t.emptyMessage }
    if (
      mode !== undefined &&
      !(tool === 'codex'
        ? isCodexMode(mode)
        : SESSION_MODES.includes(mode as SessionMode))
    )
      return { error: t.noSuchSession }
    const task =
      taskId === undefined
        ? undefined
        : allTaskViews(dataDir).find(
            (each) => each.id === taskId && each.status === 'open'
          )
    if (taskId !== undefined && !task) return { error: t.noSuchTask }
    // The skills you kept of those offered (H13): named in one line
    const offered = task ? keptSkills(task, tool, kept) : []
    const said = withSkillLine(typed, skillLine(offered))
    const name = task?.title.replace(/\s+/g, ' ').trim().slice(0, NAME_CHARS)
    let session: string
    if (tool === 'codex') {
      const ready = await codexTools()
      if (!ready.codex.ready) return { error: t.codexNotReady }
      const started = await codex.begin(folder, said.slice(0, FIRST_CHARS), {
        ...(name && { name }),
        ...(mode !== undefined && { mode: mode as CodexMode }),
      })
      if (!started.session)
        return { error: t.sessionNotStarted(started.error ?? '', 'Codex') }
      session = started.session
    } else {
      session = randomUUID()
      const started = host.begin(session, folder, said.slice(0, FIRST_CHARS), {
        ...(name && { name }),
        ...(mode !== undefined && { mode: mode as SessionMode }),
      })
      if (started.error) return { error: t.sessionNotStarted(started.error) }
    }
    if (task) linkStarted(task, tool, session, folder, marker)
    if (task)
      recordOffer(dataDir, sessionKey(tool, session), {
        at: new Date().toISOString(),
        tool,
        task: task.id,
        skills: offered,
      })
    return { id: `${tool}:${session}` }
  })

  /**
   * Starts Pace on Todo (src/pace/todo.ts) with what you typed: a Claude
   * Code session in Pace's own folder, reading and suggesting with
   * Pacenote's tools alone; area, when you opened it from a project. Its
   * page's id.
   */
  ipc.handleDenying('pacenote:sessions:pace', noSuch, (said, area) => {
    const t = localized(text)
    if (settings.effectiveEnv().TASKS_LINK_SESSIONS !== 'on')
      return { error: t.sessionsOff }
    const typed = typeof said === 'string' ? said.trim() : ''
    if (!typed) return { error: t.emptyMessage }
    const project =
      typeof area === 'string' && area.trim()
        ? area.trim().slice(0, 200)
        : undefined
    const session = randomUUID()
    const started = host.begin(
      session,
      makePaceFolder(dataDir),
      paceFirstMessage(typed.slice(0, MESSAGE_CHARS), getLocale(), project),
      { name: paceName(typed) }
    )
    if (started.error) return { error: t.sessionNotStarted(started.error) }
    return { id: `claude:${session}` }
  })

  /** Runs Codex as you would: your PATH, outside any project */
  const codexRunner = (args: string[]) =>
    runProcess(cliBins().codex, args, {
      cwd: homedir(),
      input: '',
      timeoutMs: 20_000,
      env: { ...hostEnv(process.env), PATH: toolPath() },
    })
  let toolsKept: { at: number; tools: Promise<SessionTools> } | undefined
  /**
   * Whether Codex can run a session here (Z1): on this Mac, signed in, and
   * new enough for its app-server; checked again after a while
   */
  const codexTools = (): Promise<SessionTools> => {
    if (toolsKept && Date.now() - toolsKept.at < TOOLS_MS)
      return toolsKept.tools
    const tools = checkCli('codex', cliBins().codex, codexRunner).then(
      (check): SessionTools => ({
        codex: !check.installed
          ? { ready: false, why: 'missing' }
          : !check.signedIn
            ? { ready: false, why: 'signedOut' }
            : !check.version ||
                olderThan(check.version, CODEX_SESSIONS_MIN_VERSION)
              ? { ready: false, why: 'old' }
              : { ready: true },
      }),
      (): SessionTools => ({ codex: { ready: false, why: 'missing' } })
    )
    toolsKept = { at: Date.now(), tools }
    return tools
  }
  ipc.handleDenying(
    'pacenote:sessions:tools',
    () => ({ codex: { ready: false } }),
    () => codexTools()
  )

  /** Your answer to what it asks: allow, allow in this session, or deny */
  ipc.handleDenying(
    'pacenote:sessions:answer',
    noSuch,
    (id, ask, answer, message) => {
      const hosted = hostedOf(id)
      if (
        !hosted ||
        typeof ask !== 'string' ||
        (answer !== 'allow' && answer !== 'always' && answer !== 'deny')
      )
        return { error: localized(text).noSuchSession }
      return done(
        rows
          .hostOf(hosted.tool)
          .answer(
            hosted.session,
            ask,
            answer,
            typeof message === 'string'
              ? message.slice(0, MESSAGE_CHARS)
              : undefined
          )
      )
    }
  )

  /** Stops the turn it is on */
  ipc.handleDenying('pacenote:sessions:stop', noSuch, (id) => {
    const hosted = hostedOf(id)
    return hosted
      ? done(rows.hostOf(hosted.tool).stop(hosted.session))
      : done({ error: 'gone' })
  })

  /** Ends its run here; the conversation stays in its tool's own log */
  ipc.handleDenying('pacenote:sessions:end', noSuch, (id) => {
    const hosted = hostedOf(id)
    if (hosted) rows.hostOf(hosted.tool).end(hosted.session)
    return {}
  })

  /** A session started for a task: in its work log, its folder kept */
  const linkStarted = (
    task: TaskView,
    tool: HostTool,
    session: string,
    folder: string,
    marker?: unknown
  ) => {
    if (task.repo) saveRepo(dataDir, task.repo, folder)
    const work = readWork(dataDir)
    // The marker its first message carries, when it is one not used yet
    const id =
      typeof marker === 'string' &&
      UUID.test(marker) &&
      !work.entries.some((entry) => entry.id === marker)
        ? marker
        : randomUUID()
    addWork(dataDir, {
      kind: 'session',
      id,
      task: task.id,
      tool,
      session,
      cwd: folder,
      startedAt: new Date().toISOString(),
    })
  }

  // A plan's next step, started by itself when you wrap one up (N9)
  const chain = planChain({
    dataDir,
    log,
    on: () => settings.effectiveEnv().TASKS_LINK_SESSIONS === 'on',
    planFirst: () => settings.effectiveEnv().TASKS_PLAN_FIRST !== 'off',
    busy: (folder) =>
      [...host.list(), ...codex.list()].some(
        (each) =>
          samePath(each.cwd, folder) && (each.busy || Boolean(each.asks))
      ),
    begin: (task, folder, message) => {
      const session = randomUUID()
      const name = task.title.replace(/\s+/g, ' ').trim().slice(0, NAME_CHARS)
      const started = host.begin(
        session,
        folder,
        message.prompt.slice(0, FIRST_CHARS),
        { name }
      )
      if (started.error) return { error: started.error }
      linkStarted(task, 'claude', session, folder, message.marker)
      return { id: `claude:${session}` }
    },
  })

  registerSessionWrapIpc(ipc, desktop, deps, rows, chain)

  /** Changes how it asks before it acts: Claude Code's modes, or Codex's */
  ipc.handleDenying('pacenote:sessions:mode', noSuch, (id, mode) => {
    const hosted = hostedOf(id)
    if (hosted?.tool === 'codex')
      return isCodexMode(mode)
        ? done(codex.setMode(hosted.session, mode))
        : { error: localized(text).noSuchSession }
    if (!hosted || !SESSION_MODES.includes(mode as SessionMode))
      return { error: localized(text).noSuchSession }
    return done(host.setMode(hosted.session, mode as SessionMode))
  })
}
