import { z } from 'zod'
import { GROUP_TASKS, SORTING_LINES, sortingOf } from '../pace/todo.js'
import { bundlesOf, readBundles } from './bundles.js'
import { respond, type TaskTools } from './mcp-shared.js'
import { allTaskViews } from './store.js'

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
        'and tasks to close as done or as no longer theirs. Nothing changes ' +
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
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (input) =>
      respond(options, () => {
        const sorting = sortingOf(input)
        if (!sorting)
          throw new Error('Nothing to suggest: give groups or close.')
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
