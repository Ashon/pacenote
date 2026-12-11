import { z } from 'zod'
import { GROUP_TASKS, SORTING_LINES, sortingOf } from '../pace/todo.js'
import { readYou } from '../you/store.js'
import { taskArea } from '../you/task-area.js'
import { bundlesOf, planAround, readBundles } from './bundles.js'
import { respond, type TaskTools } from './mcp-shared.js'
import { CLI_NAMES } from './own-ai.js'
import { stepsOf } from './plan.js'
import { allTaskViews } from './store.js'
import { readWork } from './work.js'

/** Sessions this many days old at most, unless their task is open */
const SESSION_DAYS = 14
/** This many sessions at most */
const SESSIONS_AT_MOST = 40

/**
 * propose_sorting: Pace on Todo suggests how to sort the user's tasks
 * (src/pace/todo.ts). It changes nothing: the call itself is the suggestion,
 * which the user's session page shows as a card of lines to apply. The tool
 * checks the tasks and groups it names, so the card names real ones.
 */
export function registerSortingTools({
  server,
  options,
  now,
  inTheirs,
}: TaskTools): void {
  server.registerTool(
    'project_sessions',
    {
      description:
        'The work sessions (Claude Code, Codex) opened for the user’s tasks, ' +
        'by project: which task each is for, whether that task is still ' +
        'open, its folder, when it started and was last opened, and the ' +
        'plan step it is when the task is one. To know what is going on in ' +
        'a project before you suggest what comes next.',
      inputSchema: {
        project: z
          .string()
          .optional()
          .describe(
            'A project (my_work area name) or repository; all if left out'
          ),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ project }) =>
      respond(options, () => {
        const at = now()
        const tasks = allTaskViews(options.dataDir, at)
        const byId = new Map(tasks.map((task) => [task.id, task]))
        const areas = readYou(options.dataDir).areas
        const records = readBundles(options.dataDir)
        const since = at - SESSION_DAYS * 86_400_000
        const wanted = project?.trim().toLowerCase()
        const byProject = new Map<string, object[]>()
        const entries = readWork(options.dataDir)
          .entries.flatMap((entry) => (entry.kind === 'session' ? [entry] : []))
          .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
        let listed = 0
        for (const entry of entries) {
          if (listed >= SESSIONS_AT_MOST) break
          const task = byId.get(entry.task)
          if (!task) continue
          const last = entry.resumedAt?.at(-1) ?? entry.startedAt
          if (task.status !== 'open' && Date.parse(last) < since) continue
          const area = taskArea(areas, task)?.name
          const name = area ?? task.repo ?? 'Other'
          if (
            wanted &&
            name.toLowerCase() !== wanted &&
            task.repo?.toLowerCase() !== wanted
          )
            continue
          const planned = planAround(tasks, records, task.id)
          const step = planned
            ? stepsOf(planned.plan, planned.members).find(
                (each) => each.task.id === task.id
              )
            : undefined
          const list = byProject.get(name) ?? []
          list.push({
            task: { id: task.id, title: task.title, status: task.status },
            tool: CLI_NAMES[entry.tool],
            folder: entry.cwd,
            startedAt: entry.startedAt,
            lastOpenedAt: last,
            ...(entry.mac && { onAnotherMac: true }),
            ...(planned &&
              step && {
                plan: {
                  title: planned.title,
                  step: step.number,
                  of: planned.members.length,
                },
              }),
          })
          byProject.set(name, list)
          listed += 1
        }
        return {
          projects: [...byProject.entries()].map(([name, sessions]) => ({
            project: name,
            sessions,
          })),
        }
      })
  )

  const why = z
    .string()
    .max(200)
    .optional()
    .describe(`Why, in a short sentence ${inTheirs}`)
  server.registerTool(
    'propose_sorting',
    {
      description:
        'Suggests to the user how to sort their open tasks (my_tasks), as a ' +
        'card on their screen: tasks to group as one piece of work (across ' +
        'projects too), tasks to put with a group they are background to, ' +
        'tasks to close as done or as no longer theirs, and a plan: work ' +
        'across projects as steps in order, a task each. Nothing changes ' +
        'until the user applies a line. Name tasks and groups by the ids ' +
        'my_tasks gives.',
      inputSchema: {
        groups: z
          .array(
            z.object({
              title: z
                .string()
                .max(80)
                .describe(`What the work is, in a few words ${inTheirs}`),
              tasks: z.array(z.string()).max(GROUP_TASKS),
              into: z
                .string()
                .optional()
                .describe(
                  'An existing group (my_tasks group.id) the tasks go with'
                ),
              why,
            })
          )
          .max(SORTING_LINES)
          .optional(),
        close: z
          .array(
            z.object({
              task: z.string(),
              as: z
                .enum(['done', 'dismissed'])
                .describe('done: it is done; dismissed: no longer theirs'),
              why,
            })
          )
          .max(SORTING_LINES)
          .optional(),
        plan: z
          .object({
            title: z
              .string()
              .max(80)
              .describe(`What the work is, in a few words ${inTheirs}`),
            steps: z
              .array(
                z.object({
                  task: z.string().describe('The step’s task (my_tasks id)'),
                  after: z
                    .array(z.string())
                    .optional()
                    .describe(
                      'The tasks of earlier steps it waits for; left out: ' +
                        'the step before it; []: none, it may go now'
                    ),
                  why,
                })
              )
              .min(2)
              .max(GROUP_TASKS)
              .describe('In order: each step is done in its task’s project'),
            why,
          })
          .optional()
          .describe(
            'Work across projects as steps in order. The user starts each ' +
              'step’s session.'
          ),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (input) =>
      respond(options, () => {
        const sorting = sortingOf(input)
        if (!sorting)
          throw new Error('Nothing to suggest: give groups, close or a plan.')
        const tasks = allTaskViews(options.dataDir, now())
        const open = new Set(
          tasks.filter((task) => task.status === 'open').map((t) => t.id)
        )
        const groups = new Set(
          bundlesOf(tasks, readBundles(options.dataDir)).groups.map((g) => g.id)
        )
        const unknown = [
          ...sorting.groups.flatMap((line) => line.tasks),
          ...sorting.close.map((line) => line.task),
          ...(sorting.plan?.steps.map((step) => step.task) ?? []),
        ].filter((id) => !open.has(id))
        const noGroup = sorting.groups
          .flatMap((line) => (line.into ? [line.into] : []))
          .filter((id) => !groups.has(id))
        if (unknown.length || noGroup.length)
          throw new Error(
            [
              unknown.length &&
                `No open task ${unknown.join(', ')}: use the ids my_tasks gives.`,
              noGroup.length &&
                `No group ${noGroup.join(', ')}: use my_tasks' group.id.`,
            ]
              .filter(Boolean)
              .join(' ')
          )
        return {
          shown:
            'The user sees this as a card and applies the lines they want. ' +
            'Nothing has changed yet. Do not repeat it in words.',
        }
      })
  )
}
