import { realpathSync } from 'node:fs'
import { allTaskViews } from '../tasks/store.js'
import { readWork } from '../tasks/work.js'
import { DAY } from '../time.js'
import { readYou } from '../you/store.js'
import { taskArea } from '../you/task-area.js'
import {
  changeRepeats,
  findRepeats,
  keepWeek,
  readRepeats,
  REPEAT_DAYS,
  repeatLook,
  shownRepeats,
  skippedPatterns,
  type RepeatInput,
} from './repeats.js'
import { readTranscript } from './steps.js'
import type { RepeatedWork, RepeatLook } from './types.js'
import type { AreaRecord } from '../you/types.js'

/**
 * A week's repeated work, for its recap: the tasks of the two weeks up to its
 * end with the sessions linked to them (tasks-work.json), each session's
 * steps read from its log, and the sessions linked to no task, each standing
 * for a task of its own. A week over is looked at once and kept as found,
 * unless asked again (its write-up written again: what it found stays); the
 * week going on is looked at again with each count.
 */

/** A session's log and what to call it, from the app's session index */
export interface SessionFile {
  file: string
  title?: string
  startedAt: string
  lastAt: string
}

/** A session on this Mac linked to no task, as the app's index has it */
export interface AloneSession extends SessionFile {
  tool: 'claude' | 'codex'
  /** The tool's id for it */
  id: string
  /** Where it ran, and its repository there (owner/name) if it has one */
  cwd: string
  repo?: string
}

export interface WeekRepeats {
  dataDir: string
  /** The week's key, as recaps use it */
  week: string
  /** When the week ends */
  end: string
  current: boolean
  session: (id: string) => SessionFile | undefined
  /** Your sessions linked to no task: looked at too */
  alone?: () => Promise<AloneSession[]>
  /** Look again even at a week over (its write-up is written again) */
  again?: boolean
  now?: Date
}

export interface WeekLook {
  items: RepeatedWork[]
  /** What it went over; a week kept from before this was counted has none */
  look?: RepeatLook
}

/** The week's suggestions and what was looked at; none when not repeated */
export async function weekRepeats(options: WeekRepeats): Promise<WeekLook> {
  const { dataDir, week, current, again } = options
  const now = options.now ?? new Date()
  const kept = readRepeats(dataDir)
  if (kept.weeks[week] && !current && !again)
    return shownLook(shownRepeats(kept, week), kept.weeks[week].look)
  const inputs = await repeatInputs(options, now)
  const skipped = skippedPatterns(kept)
  const found = findRepeats(inputs, { patterns: skipped })
  const alike = skipped.size
    ? findRepeats(inputs, { patterns: new Set() }).length > found.length
    : false
  const look = repeatLook(inputs, found.length, alike, now)
  return changeRepeats(dataDir, (file) => {
    keepWeek(file, week, found, current, now, look, again)
    return shownLook(shownRepeats(file, week), look)
  })
}

/**
 * A week's suggestions with what it looked at: a reason only when none is
 * shown, and when it found some that are not shown now, that you said no
 * to them (dismissed, made a skill of, marked other work)
 */
function shownLook(items: RepeatedWork[], look: RepeatLook | undefined) {
  if (!look) return { items }
  const { why, ...rest } = look
  return {
    items,
    look: items.length ? rest : { ...rest, why: why ?? ('skipped' as const) },
  }
}

/** The two weeks' tasks with their sessions and the steps each ran */
export async function repeatInputs(
  options: WeekRepeats,
  now: Date
): Promise<RepeatInput[]> {
  const until = Math.min(Date.parse(options.end), now.getTime())
  const since = until - REPEAT_DAYS * DAY
  const within = (at: string | undefined) => {
    const time = at ? Date.parse(at) : NaN
    return time >= since && time <= until
  }
  const areas = readYou(options.dataDir).areas
  const entries = readWork(options.dataDir).entries
  const inputs: RepeatInput[] = []
  // Linked to a task looked at here: not looked at alone. A session whose
  // task was deleted or dismissed is still your work, so it is looked at
  // alone
  const tasks = allTaskViews(options.dataDir).filter(
    (task) => task.status !== 'dismissed'
  )
  const live = new Set(tasks.map((task) => task.id))
  const linked = new Set(
    entries.flatMap((e) =>
      e.kind === 'session' && e.session && live.has(e.task)
        ? [`${e.tool}:${e.session}`]
        : []
    )
  )
  for (const session of (await options.alone?.()) ?? []) {
    if (linked.has(`${session.tool}:${session.id}`)) continue
    if (!within(session.startedAt)) continue
    const read = await readTranscript(session.tool, session.file)
    if (!read?.steps.length) continue
    const minutes = Math.round(
      (Date.parse(session.lastAt) - Date.parse(session.startedAt)) / 60_000
    )
    const area = session.repo ? repoArea(areas, session.repo) : undefined
    inputs.push({
      id: `session:${session.tool}:${session.id}`,
      title: session.title ?? '',
      at: session.startedAt,
      alone: true,
      ...(area ? { area } : {}),
      ...(session.repo
        ? { repo: session.repo }
        : { folder: realFolder(session.cwd) }),
      sessions: [
        {
          tool: session.tool,
          id: session.id,
          file: session.file,
          title: session.title ?? '',
          at: session.startedAt,
          ...(minutes >= 0 ? { minutes } : {}),
          steps: read.steps,
        },
      ],
    })
  }
  for (const task of tasks) {
    const sessions: RepeatInput['sessions'] = []
    for (const entry of entries) {
      if (entry.kind !== 'session' || entry.task !== task.id) continue
      if (!entry.session || !within(entry.startedAt)) continue
      if (entry.tool !== 'claude' && entry.tool !== 'codex') continue
      const found = options.session(entry.session)
      if (!found) continue
      const read = await readTranscript(entry.tool, found.file)
      if (!read) continue
      const minutes = Math.round(
        (Date.parse(found.lastAt) - Date.parse(found.startedAt)) / 60_000
      )
      sessions.push({
        tool: entry.tool,
        id: entry.session,
        file: found.file,
        title: found.title || task.title,
        at: found.startedAt,
        ...(minutes >= 0 ? { minutes } : {}),
        steps: read.steps,
      })
    }
    if (sessions.length === 0) continue
    const area = taskArea(areas, task)
    const at = within(task.settledAt)
      ? task.settledAt!
      : sessions
          .map((s) => s.at)
          .sort()
          .at(-1)!
    inputs.push({
      id: task.id,
      title: task.title,
      at,
      ...(task.status === 'done' ? { outcome: 'done' } : {}),
      ...(task.action ? { action: task.action } : {}),
      ...(area ? { area } : {}),
      ...(task.repo ? { repo: task.repo } : {}),
      sessions,
    })
  }
  return inputs
}

/** The area a repository is part of, if one is */
function repoArea(
  areas: readonly AreaRecord[],
  repo: string
): { id: string; name: string } | undefined {
  const key = repo.toLowerCase()
  const area = areas.find(
    (a) => !a.left && a.parts.some((p) => p.kind === 'repo' && p.id === key)
  )
  return area && { id: area.id, name: area.name }
}

/**
 * A folder by its real path, so one folder reached two ways (a link, /tmp
 * and /private/tmp) is one place; as given when it is gone
 */
function realFolder(folder: string): string {
  try {
    return realpathSync.native(folder)
  } catch {
    return folder
  }
}
