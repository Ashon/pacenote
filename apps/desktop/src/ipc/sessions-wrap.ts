import { localized } from '../../../../src/i18n/locale.js'
import { closeSession } from '../../../../src/sessions/closed.js'
import { readSkills } from '../../../../src/skills/store.js'
import {
  cleanFeedback,
  readUses,
  recordFeedback,
  sessionKey,
  sessionSkills,
} from '../../../../src/skills/uses-file.js'
import type {
  SessionRow,
  SessionWrapDraft,
} from '../../../../src/sessions/types.js'
import { CLI_NAMES } from '../../../../src/tasks/own-ai.js'
import { allTaskViews } from '../../../../src/tasks/store.js'
import {
  WORK_TOOL_CLIENTS,
  type TaskView,
} from '../../../../src/tasks/types.js'
import { addFollowUp, closeTask } from '../../../../src/tasks/write.js'
import { keepNote } from '../../../../src/you/note-keep.js'
import { noteChangeOf } from '../../../../src/you/note.js'
import { readSessionLog } from '../session-log.js'
import { text } from '../main.text.js'
import type { Desktop } from './context.js'
import type { Ipc } from './gate.js'
import {
  hostedOf,
  noSuchSession,
  type SessionRows,
  type SessionsDeps,
} from './session-rows.js'

/** Closing a session, and wrapping it up into its task */
export function registerSessionWrapIpc(
  ipc: Ipc,
  { dataDir, log }: Desktop,
  { sessions, skillUses }: SessionsDeps,
  rows: SessionRows,
  /** A plan's next step, started by itself when its switch is on (N9) */
  chain: (taskId: string) => void = () => {}
): void {
  /**
   * Closes it: its run here ends, and it moves to Ended until it writes to
   * its log again. Its tool keeps the conversation, to read or continue.
   */
  const closeHere = (id: string) => {
    const hosted = hostedOf(id)
    if (hosted) rows.hostOf(hosted.tool).end(hosted.session)
    closeSession(dataDir, id)
    rows.forget(id)
  }
  ipc.handleDenying('pacenote:sessions:close', noSuchSession, async (id) => {
    const row = await rows.rowOf(id)
    if (!row) return { error: localized(text).noSuchSession }
    closeHere(row.id)
    return {}
  })

  /** Its open task and its last turns, for its Wrap up; or why there is none */
  const wrapOf = async (
    id: unknown
  ): Promise<{ row: SessionRow; task: TaskView } | { error: string }> => {
    const t = localized(text)
    const row = await rows.rowOf(id)
    if (!row || row.tool === 'opencode') return { error: t.noSuchSession }
    if (!row.task) return { error: t.sessionNoTask }
    const task = allTaskViews(dataDir).find((each) => each.id === row.task!.id)
    if (!task) return { error: t.noSuchTask }
    if (task.status !== 'open') return { error: t.sessionTaskClosed }
    return { row, task }
  }

  /**
   * How its work on its task ended, as your AI reads its last turns: what was
   * done and what is left, for you to change before you wrap it up
   */
  ipc.handleDenying(
    'pacenote:sessions:wrap-draft',
    noSuchSession,
    async (id): Promise<SessionWrapDraft> => {
      const t = localized(text)
      const found = await wrapOf(id)
      if ('error' in found) return found
      const { row, task } = found
      const file = rows.logOf(row)
      const items = file ? readSessionLog(file, row.tool) : []
      if (!items.length) return { error: t.noSessionLog(CLI_NAMES[row.tool]) }
      const [draft] = await Promise.all([
        sessions.judgeNow(task, items, row.branch),
        skillUses?.refreshOne(sessionKey(row.tool, row.session)),
      ])
      if ('error' in draft) {
        log.warn(`Could not write how ${row.id} ended: ${draft.error}`)
        return { error: t.wrapNotWritten }
      }
      // How it used your skills, for Helped? / Not really (H15)
      const skills = sessionSkills(readUses(dataDir), row.tool, row.session)
      return skills.length ? { ...draft, skills } : draft
    }
  )

  /**
   * Wraps it up: its task closes with what was done, each thing left you kept
   * becomes a task after it, and the session closes, unless you keep it open
   */
  ipc.handleDenying(
    'pacenote:sessions:wrap-up',
    noSuchSession,
    async (id, how) => {
      const found = await wrapOf(id)
      if ('error' in found) return found
      const { row, task } = found
      const { summary, keep, close, note, feedback } = (how ?? {}) as Record<
        string,
        unknown
      >
      // What you said of the skills it used; none when you skipped it
      if (feedback !== undefined)
        recordFeedback(
          dataDir,
          sessionKey(row.tool, row.session),
          cleanFeedback(
            feedback,
            new Set(readSkills(dataDir).skills.map((skill) => skill.name))
          )
        )
      closeTask(dataDir, task.id, 'resolved', new Date(), {
        by: WORK_TOOL_CLIENTS[row.tool],
        wrapUp: typeof summary === 'string' ? summary : undefined,
      })
      let kept = 0
      for (const title of Array.isArray(keep) ? keep.slice(0, 10) : [])
        if (
          typeof title === 'string' &&
          title.trim() &&
          !(
            'error' in
            addFollowUp(
              dataDir,
              {
                title: title.trim().slice(0, 200),
                why: 'Left after it, from its session',
                after: task.id,
              },
              { addedBy: 'pacenote' }
            )
          )
        )
          kept += 1
      // Pace keeps the project's note with what the draft said changed
      const noted = keepNote(dataDir, task, noteChangeOf(note))
      if (close !== false) closeHere(row.id)
      // After it closed, so it is no longer the one writing in its folder
      chain(task.id)
      log.info(
        `Wrapped up ${task.id} from its ${row.tool} session${kept ? `, ${kept} left kept as tasks` : ''}${noted ? `, its project's note changed (${noted.changed.join(', ')})` : ''}`
      )
      return { kept }
    }
  )
}
