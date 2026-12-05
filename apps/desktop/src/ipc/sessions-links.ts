import { localized } from '../../../../src/i18n/locale.js'
import type { SessionRow } from '../../../../src/sessions/types.js'
import { allTaskViews } from '../../../../src/tasks/store.js'
import {
  changeWork,
  linkSession,
  unlinkSession,
} from '../../../../src/tasks/work.js'
import { addYourTask } from '../../../../src/tasks/write.js'
import { text } from '../main.text.js'
import type { Desktop } from './context.js'
import type { Ipc } from './gate.js'
import {
  noSuchSession,
  type SessionRows,
  type SessionsDeps,
} from './session-rows.js'

/** Sessions and the tasks they are the work of: linking one, taking it off */
export function sessionLinks(
  { dataDir }: Desktop,
  { sessions }: SessionsDeps,
  rows: SessionRows
) {
  /** A session as last shown, while it can be linked to a task */
  const linkable = (id: unknown) => {
    const row = typeof id === 'string' ? rows.shown(id) : undefined
    return row && row.tool !== 'opencode' ? row : undefined
  }
  const linkTo = (row: SessionRow, task: string) => {
    changeWork(dataDir, (file) =>
      linkSession(
        file,
        {
          task,
          tool: row.tool,
          session: row.session,
          cwd: row.cwd,
          startedAt: row.startedAt,
        },
        new Date()
      )
    )
    // A session that is the task's lends it its branch: look again.
    sessions.linkSoon(true)
  }

  return { linkable, linkTo }
}

export function registerSessionLinksIpc(
  ipc: Ipc,
  desktop: Desktop,
  deps: SessionsDeps,
  rows: SessionRows
): ReturnType<typeof sessionLinks> {
  const { dataDir } = desktop
  const links = sessionLinks(desktop, deps, rows)
  const { linkable, linkTo } = links
  /** Links a session to an open task: it is that task's work */
  ipc.handleDenying('pacenote:sessions:link', noSuchSession, (id, taskId) => {
    const t = localized(text)
    const row = linkable(id)
    const task = allTaskViews(dataDir).find(
      (task) => task.id === taskId && task.status === 'open'
    )
    if (!row) return { error: t.noSuchSession }
    if (!task) return { error: t.noSuchTask }
    linkTo(row, task.id)
    return {}
  })

  /** Takes a session off its task: not found for it again */
  ipc.handleDenying('pacenote:sessions:unlink', noSuchSession, (id) => {
    const row = linkable(id)
    if (!row) return { error: localized(text).noSuchSession }
    changeWork(dataDir, (file) => unlinkSession(file, row.session, new Date()))
    return {}
  })

  /**
   * A task of your own from a session, in its repository's project, with
   * the session as its work
   */
  ipc.handleDenying('pacenote:sessions:make-task', noSuchSession, (id) => {
    const row = linkable(id)
    if (!row) return { error: localized(text).noSuchSession }
    const added = addYourTask(dataDir, { title: row.title, repo: row.repo })
    if (!added) return { error: localized(text).noSuchSession }
    if ('error' in added) return added
    linkTo(row, added.id)
    return { task: added.id }
  })

  return links
}
