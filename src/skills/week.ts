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
  shownRepeats,
  skippedPatterns,
  type RepeatInput,
} from './repeats.js'
import { readTranscript } from './steps.js'
import type { RepeatedWork } from './types.js'

/**
 * A week's repeated work, for its recap: the tasks of the two weeks up to its
 * end with the sessions linked to them (tasks-work.json), each session's
 * steps read from its log. A week over is looked at once and kept as found;
 * the week going on is looked at again with each count.
 */

/** A session's log and what to call it, from the app's session index */
export interface SessionFile {
  file: string
  title?: string
  startedAt: string
  lastAt: string
}

export interface WeekRepeats {
  dataDir: string
  /** The week's key, as recaps use it */
  week: string
  /** When the week ends */
  end: string
  current: boolean
  session: (id: string) => SessionFile | undefined
  now?: Date
}

/** The week's suggestions; nothing when there is no repeated work */
export async function weekRepeats(
  options: WeekRepeats
): Promise<RepeatedWork[]> {
  const { dataDir, week, current } = options
  const now = options.now ?? new Date()
  const kept = readRepeats(dataDir)
  if (kept.weeks[week] && !current) return shownRepeats(kept, week)
  const found = findRepeats(await repeatInputs(options, now), {
    patterns: skippedPatterns(kept),
  })
  return changeRepeats(dataDir, (file) => {
    keepWeek(file, week, found, current, now)
    return shownRepeats(file, week)
  })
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
  for (const task of allTaskViews(options.dataDir)) {
    if (task.status === 'dismissed') continue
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
