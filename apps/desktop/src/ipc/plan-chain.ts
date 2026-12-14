import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import type { Logger } from '../../../../src/logger.js'
import {
  notePlanLast,
  planAround,
  readBundles,
} from '../../../../src/tasks/bundles.js'
import { taskContext } from '../../../../src/tasks/context.js'
import { repoFolder } from '../../../../src/tasks/folders.js'
import { unblockedBy, type PlanLast } from '../../../../src/tasks/plan.js'
import { allTaskViews } from '../../../../src/tasks/store.js'
import type { TaskView } from '../../../../src/tasks/types.js'
import { readWork } from '../../../../src/tasks/work.js'
import {
  fittingSkills,
  handoffPrompt,
  keepOffer,
  noteFor,
  planFor,
} from '../handoff.js'

/**
 * A plan's "start the next step by itself" (N9): when you wrap a step up in
 * its session, each step that waited for it and may go now starts in its
 * project's folder, with how this step ended and the project's note in its
 * first message (N14). Only on your wrap-up, never because a session rests,
 * and not in a folder another session is writing in: then, as when its
 * project has no folder yet, the group says so in a line, for you to start it.
 */
export function planChain(deps: {
  dataDir: string
  log: Logger
  /** Sessions here are on */
  on: () => boolean
  planFirst: () => boolean
  /** Another session works or asks in the folder now */
  busy: (folder: string) => boolean
  /** Starts a Claude Code session for the task: its page's id, or why not */
  begin: (
    task: TaskView,
    folder: string,
    message: { prompt: string; marker: string }
  ) => { id?: string; error?: string }
}): (taskId: string) => void {
  const { dataDir, log } = deps
  return (taskId) => {
    if (!deps.on()) return
    const tasks = allTaskViews(dataDir)
    const planned = planAround(tasks, readBundles(dataDir), taskId)
    if (!planned?.plan.chain) return
    const said: Omit<PlanLast, 'at'>[] = []
    for (const step of unblockedBy(planned.plan, planned.members, taskId)) {
      const task = step.task
      const folder = task.repo ? repoFolder(dataDir, task.repo) : undefined
      const held = (what: 'busy' | 'folder' | 'failed') => {
        said.push({ task: task.id, what })
        log.info(
          `Did not start step ${step.number} of plan ${planned.id} (${what})`
        )
      }
      if (!folder || !existsSync(folder)) {
        held('folder')
        continue
      }
      if (deps.busy(folder)) {
        held('busy')
        continue
      }
      const marker = randomUUID()
      const context = taskContext(
        task,
        tasks,
        readWork(dataDir).entries,
        [],
        'en'
      )
      const skills = fittingSkills(dataDir, task, 'claude')
      const prompt = handoffPrompt(task, context, {
        marker,
        planFirst: deps.planFirst(),
        tool: 'claude',
        note: noteFor(dataDir, task),
        plan: planFor(dataDir, task.id),
        skills,
      })
      const started = deps.begin(task, folder, { prompt, marker })
      if (!started.id) {
        log.warn(
          `Could not start step ${step.number} of plan ${planned.id}: ${started.error ?? ''}`
        )
        held('failed')
        continue
      }
      keepOffer(dataDir, marker, task, 'claude', skills)
      said.push({ task: task.id, what: 'started', session: started.id })
      log.info(`Started step ${step.number} of plan ${planned.id}`)
    }
    if (said.length) notePlanLast(dataDir, planned.id, said)
  }
}
