import type { TaskView } from '../tasks/types.js'
import { noteLines, paceNote } from './note.js'
import { changeYou, readYou } from './store.js'
import { taskArea } from './task-area.js'
import type { AreaNote, AreaNoteDraft, NoteField } from './types.js'

/**
 * Pace keeping a project's note as a task in it wraps up: from the app's Wrap
 * up (its draft says what changed) and from a session that closes its task
 * through close_task or wrap_up_task.
 */

/** The area a task is in, with its note, for Pace to read before it writes */
export function noteToKeep(
  dataDir: string,
  task: Pick<TaskView, 'repo' | 'source' | 'group'>
): { id: string; area: string; note?: AreaNote } | undefined {
  const records = readYou(dataDir).areas
  const area = taskArea(records, task)
  if (!area) return undefined
  const note = records.find((record) => record.id === area.id)?.note
  return { id: area.id, area: area.name, ...(note ? { note } : {}) }
}

/** What an AI is told about the note it may change, and how to say so */
export function noteChangeLines(
  kept: { area: string; note?: AreaNote } | undefined
): string[] {
  if (!kept) return []
  return [
    `<project-note area="${kept.area.replace(/"/g, "'")}">`,
    ...(kept.note ? noteLines(kept.note) : ['(empty)']),
    '</project-note>',
  ]
}

/** How the JSON says a change to the note */
export const NOTE_CHANGE_SHAPE =
  '{"goal": "…", "doing": "…", "stuck": "…", "next": "…", "know": "…"}: Goal, In progress, Stuck, Next, Good to know. Give only the fields this work changes, each in full as it should read now (an empty string clears one); {} when the note still holds. Short: a line or two each, the whole note under 2,000 characters.'

/** Keeps Pace's change on the note of the area a task is in */
export function keepNote(
  dataDir: string,
  task: Pick<TaskView, 'id' | 'repo' | 'source' | 'group'>,
  change: AreaNoteDraft | undefined,
  now = new Date()
): { area: string; changed: NoteField[] } | undefined {
  if (!change) return undefined
  const kept = noteToKeep(dataDir, task)
  if (!kept) return undefined
  let changed: NoteField[] = []
  changeYou(dataDir, (file) => {
    const result = paceNote(file, kept.id, change, now, task.id)
    changed = result.changed
    return result.file
  })
  return changed.length ? { area: kept.area, changed } : undefined
}
