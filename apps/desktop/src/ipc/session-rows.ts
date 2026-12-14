import type { SkillUsesRefresher } from '../skill-uses.js'
import { isPaceFolder, paceFolder } from '../../../../src/pace/todo.js'
import { homedir } from 'node:os'
import path from 'node:path'
import { localized } from '../../../../src/i18n/locale.js'
import { readClosed } from '../../../../src/sessions/closed.js'
import type { MacAsk } from '../../../../src/macs/asks.js'
import type {
  HostTool,
  SessionRow,
  SessionsView,
  SessionTalk,
} from '../../../../src/sessions/types.js'
import { sessionsView } from '../../../../src/sessions/view.js'
import { SingleFlight } from '../../../../src/single-flight.js'
import { codexLogs, yourFolder } from '../../../../src/tasks/folders.js'
import { allTaskViews } from '../../../../src/tasks/store.js'
import { readWork } from '../../../../src/tasks/work.js'
import { readYou } from '../../../../src/you/store.js'
import { SessionTalkFollower } from '../session-log.js'
import { text } from '../main.text.js'
import {
  claudeLog,
  CodexTitles,
  codexToday,
  type OpenClaude,
  type OpenSessions,
} from '../open-sessions.js'
import type { CodexHost } from '../codex-host.js'
import type { SessionHost } from '../session-host.js'
import type { TaskSessions } from '../task-sessions.js'
import type { TodoSettings } from '../todo-settings.js'
import type { Desktop } from './context.js'

/** The logs kept read, for a page asking every few seconds */
const LOGS_KEPT = 4
/** How much of a turn its page shows: an answer in full, mostly */
const TURN_CHARS = 12_000

/** What the sessions IPC is given besides the desktop's own */
export interface SessionsDeps {
  sessions: TaskSessions
  /** How sessions use your skills, read over now and then (H14) */
  skillUses?: SkillUsesRefresher
  openSessions: OpenSessions
  /** The Claude Code sessions Pacenote runs (session-host.ts) */
  host: SessionHost
  /** The Codex sessions Pacenote runs (codex-host.ts) */
  codex: CodexHost
  todo: Pick<TodoSettings, 'hasApp'>
  /**
   * Your other Macs linked to this one, and asking one of them for its
   * sessions; none when this app does not keep your Macs
   */
  otherMacs?: {
    linked: () => { id: string; name: string; sessions?: boolean }[]
    ask: (mac: string, what: MacAsk, args: unknown[]) => Promise<unknown>
  }
}

/** What a window that may not ask is told: no such session */
export const noSuchSession = () => ({ error: localized(text).noSuchSession })

/**
 * A session Pacenote runs, by its row's id: Claude Code's (claude:) or
 * Codex's (codex:)
 */
export const hostedOf = (
  id: unknown
): { tool: HostTool; session: string } | undefined => {
  if (typeof id !== 'string') return undefined
  for (const tool of ['claude', 'codex'] as const)
    if (id.startsWith(`${tool}:`) && id.length > tool.length + 1)
      return { tool, session: id.slice(tool.length + 1) }
  return undefined
}

/**
 * The sessions on this Mac as last listed (src/sessions/view.ts), for the
 * handlers that act on one by its row: the list read, each row with where it
 * runs, its log and how Pacenote runs it now
 */
export function sessionRows(desktop: Desktop, deps: SessionsDeps) {
  const { dataDir, settings } = desktop
  const { sessions, openSessions, host, codex } = deps
  const home = homedir()
  const codexTitles = new CodexTitles(
    process.env.CODEX_HOME || path.join(home, '.codex')
  )
  /** Your folders, and Pace's on Todo (src/pace/todo.ts) */
  const yours = (cwd: string) =>
    isPaceFolder(dataDir, cwd) || yourFolder(home, cwd, [dataDir])
  /** The host that runs a tool's sessions */
  const hostOf = (tool: 'claude' | 'codex') =>
    tool === 'claude' ? host : codex
  /**
   * The processes Pacenote runs sessions in, and the ones it ran while
   * Claude Code still lists them: one let go stays on that list as it quits
   * (and in the listing kept a few seconds), open nowhere else
   */
  const ran = new Set<number>()
  /** The sessions Claude Code lists that are open somewhere else */
  const elsewhere = (listed: OpenClaude[] | undefined) => {
    const running = new Set<number>()
    for (const h of host.list())
      if (h.pid !== undefined) {
        running.add(h.pid)
        ran.add(h.pid)
      }
    if (listed) {
      const pids = new Set(listed.map((agent) => agent.pid))
      for (const pid of ran)
        if (!running.has(pid) && !pids.has(pid)) ran.delete(pid)
    }
    return listed?.filter(
      (agent) => agent.pid === undefined || !ran.has(agent.pid)
    )
  }
  /** Where each Claude Code session ran while open, for once it ends */
  const seen = new Map<
    string,
    { where: OpenClaude['where']; terminal?: string }
  >()
  /** The rows last shown, the app each open one runs in, and its group */
  let shown = new Map<string, SessionRow>()
  let shownIn = new Map<string, { app?: string; group?: string }>()
  const viewing = new SingleFlight<SessionsView>()

  const read = async (): Promise<SessionsView> => {
    const now = Date.now()
    const day = new Date(now)
    day.setHours(0, 0, 0, 0)
    const dayStart = day.getTime()
    const others = elsewhere(await openSessions.list(now))
    // Opened somewhere else after Pacenote ran it: Pacenote lets go while it
    // rests, so the place you type in last has it, one conversation
    for (const h of host.list())
      if (
        others?.some(
          (agent) =>
            agent.session === h.session && (agent.startedAt ?? '') > h.startedAt
        )
      )
        host.letGo(h.session)
    // The sessions Pacenote runs, in place of how Claude Code lists them
    const hosted: OpenClaude[] = host.list().map((h) => ({
      session: h.session,
      cwd: h.cwd,
      ...(h.name ? { name: h.name } : {}),
      busy: h.busy,
      ...(h.asks ? { asks: h.asks } : {}),
      startedAt: h.startedAt,
      where: 'pacenote',
    }))
    const agents = others
      ?.filter((agent) => !host.has(agent.session))
      .concat(hosted)
      .filter((agent) => yours(agent.cwd))
    // The Codex sessions Pacenote runs, whether Claude Code lists its own
    const codexRun: OpenClaude[] = codex
      .list()
      .filter((h) => yours(h.cwd))
      .map((h) => ({
        tool: 'codex',
        session: h.session,
        cwd: h.cwd,
        ...(h.name ? { name: h.name } : {}),
        busy: h.busy,
        ...(h.asks ? { asks: h.asks } : {}),
        startedAt: h.startedAt,
        where: 'pacenote',
      }))
    if (settings.effectiveEnv().TASKS_LINK_SESSIONS !== 'on')
      return {
        on: false,
        open: [],
        ended: [],
        counts: { open: 0, working: 0, turn: 0, ended: 0 },
        listed: !!agents,
        found: {
          claude: {
            open: agents?.length ?? 0,
            where: [...new Set(agents?.map((agent) => agent.where))],
          },
          codex: { today: await codexToday(codexLogs(home, dayStart, now)) },
        },
      }
    await sessions.index.refresh(now)
    const titles = await codexTitles.get()
    const logged = sessions.index
      .sessions()
      .filter((s) => yours(s.cwd))
      .map((s) =>
        s.tool === 'codex' && titles.has(s.session)
          ? { ...s, autoTitle: titles.get(s.session) }
          : s
      )
    const repos = await sessions.repos.all([
      ...logged.map((s) => s.cwd),
      ...(agents ?? []).map((agent) => agent.cwd),
      ...codexRun.map((agent) => agent.cwd),
    ])
    const areas = readYou(dataDir)
      .areas.filter((area) => !area.left)
      .map((area) => ({
        id: area.id,
        name: area.name,
        repos: area.parts.flatMap((p) => (p.kind === 'repo' ? [p.id] : [])),
      }))
    const all = allTaskViews(dataDir)
    const titleOf = new Map(all.map((task) => [task.id, task.title]))
    const open = new Set(
      all.filter((task) => task.status === 'open').map((task) => task.id)
    )
    const work = readWork(dataDir)
    const tasks = new Map<string, { id: string; title: string }>()
    for (const entry of work.entries)
      if (entry.kind === 'session' && entry.session && titleOf.has(entry.task))
        tasks.set(entry.session, {
          id: entry.task,
          title: titleOf.get(entry.task)!,
          ...(open.has(entry.task) ? {} : { closed: true as const }),
        })
    // What a session not linked to a task looks like, while the task is open
    const suggested = new Map<
      string,
      { id: string; task: { id: string; title: string } }
    >()
    for (const suggestion of work.suggested ?? [])
      if (suggestion.session && open.has(suggestion.task))
        suggested.set(suggestion.session, {
          id: suggestion.id,
          task: { id: suggestion.task, title: titleOf.get(suggestion.task)! },
        })
    const view = sessionsView({
      pace: paceFolder(dataDir),
      now,
      dayStart,
      agents,
      codex: codexRun,
      logged,
      repos,
      areas,
      tasks,
      suggested,
      seen,
      closed: readClosed(dataDir),
    })
    const apps = new Map(agents?.map((agent) => [agent.session, agent.app]))
    for (const agent of codexRun) apps.delete(agent.session)
    for (const agent of agents ?? [])
      seen.set(agent.session, { where: agent.where, terminal: agent.terminal })
    const listedRows = view.open.flatMap((g) =>
      g.sessions.map((row) => ({ row, group: g.name }))
    )
    shown = new Map(
      [...listedRows.map(({ row }) => row), ...view.ended].map((row) => [
        row.id,
        row,
      ])
    )
    shownIn = new Map(
      listedRows.map(({ row, group }) => [
        row.id,
        { app: apps.get(row.session), group },
      ])
    )
    return { on: true, ...view }
  }

  /**
   * The logs read last, each followed as it grows: a long session's page
   * reads only what was written since it was last shown
   */
  const logs = new Map<string, SessionTalkFollower>()
  /** Its turns and steps, and its plan while a step of it is left */
  const readLog = (
    file: string,
    row: SessionRow
  ): Pick<SessionTalk, 'items' | 'plan' | 'made'> => {
    const follower =
      logs.get(file) ??
      new SessionTalkFollower(file, row.tool, TURN_CHARS, row.cwd)
    // The one read last is kept longest
    logs.delete(file)
    logs.set(file, follower)
    for (const old of logs.keys()) if (logs.size > LOGS_KEPT) logs.delete(old)
    return follower.read()
  }

  /**
   * Its log: Claude Code's by its id, the one Codex said for a session
   * Pacenote runs, else the one the index found
   */
  const logOf = (row: SessionRow) =>
    (row.tool === 'claude'
      ? claudeLog(home, row.session)
      : row.tool === 'codex'
        ? codex.file(row.session)
        : undefined) ?? sessions.index.session(row.session)?.file
  /** How Pacenote runs it now, for its page */
  const liveOf = (row: SessionRow) =>
    row.tool === 'claude'
      ? host.get(row.session)
      : row.tool === 'codex'
        ? codex.get(row.session)
        : undefined

  /** A session as last shown; the list read first for a page opened first */
  const rowOf = async (id: unknown) => {
    if (typeof id !== 'string') return undefined
    if (!shown.has(id)) await viewing.run(read).catch(() => undefined)
    // One started just now, after the read that was under way began
    const hosted = hostedOf(id)
    if (!shown.has(id) && hosted && hostOf(hosted.tool).has(hosted.session))
      await viewing.run(read).catch(() => undefined)
    return shown.get(id)
  }

  return {
    /** The list, read now, or the read under way */
    view: () => viewing.run(read),
    /** Reads the list again, for a row that changed since; never throws */
    refresh: async () => {
      await viewing.run(read).catch(() => undefined)
    },
    /** A row as last shown */
    shown: (id: string) => shown.get(id),
    /** The app an open row runs in, and its group */
    shownIn: (id: string) => shownIn.get(id),
    /** Takes a row off what was shown: listed anew from the next read on */
    forget: (id: string) => {
      shown.delete(id)
    },
    rowOf,
    elsewhere,
    yours,
    hostOf,
    logOf,
    liveOf,
    readLog,
  }
}

export type SessionRows = ReturnType<typeof sessionRows>
