import { homedir } from 'node:os'
import { limitField, recapFields } from '../mcp-tools.js'
import { skillsFor } from '../skills/uses.js'
import type { Audience } from '../you/areas.js'
import { countRecap, periodCommits, periodKey } from '../you/recap.js'
import { noteLines, repoNote, taskNote } from '../you/note.js'
import { countYou, readYou } from '../you/store.js'
import type { AreaNote, AreaRole } from '../you/types.js'
import { z } from 'zod'
import { outcomeOf, taskContext, threadOf } from './context.js'
import { CLI_NAMES } from './own-ai.js'
import { bundlesOf, groupAround, planAround, readBundles } from './bundles.js'
import { stepsOf } from './plan.js'
import { isFillUpdate } from './filled.js'
import type { TaskToolsOptions } from './mcp.js'
import { respond, taskRef, type TaskTools } from './mcp-shared.js'
import { sourceNames, sourceOf, taskIdOf } from './sources.js'
import { allTaskViews, tasksView } from './store.js'
import type { TasksView, TaskView } from './types.js'
import { readWork } from './work.js'

/**
 * The tools that read the user's tasks and work: task_context, one task to
 * work on with what came before it; my_recap, a day, a week or a month;
 * my_work, where they contribute; project_note, what they keep on a project;
 * and my_tasks, their open tasks
 */
/**
 * The user's skills that fit a task (H13), for the session working on it:
 * loaded by name like any skill, when they help
 */
function skillsFitting(
  dataDir: string,
  home: string,
  task: TaskView
): Record<string, unknown> {
  try {
    const skills = skillsFor({ dataDir, home }, task)
    return skills.length
      ? {
          skills: skills.map((skill) => ({
            name: skill.name,
            description: skill.description,
            version: skill.version,
            why: skill.why,
            installedFor: skill.tools,
          })),
          skillsNote:
            'Skills the user keeps in Pacenote that fit this task: load one by its name when it helps.',
        }
      : {}
  } catch {
    return {}
  }
}

export function registerReadTools({
  server,
  options,
  now,
  track,
}: TaskTools): void {
  server.registerTool(
    'task_context',
    {
      description:
        "One of the user's tasks, to work on it: what was asked, by whom and " +
        'where, the thread summed up, its repository, and what came before ' +
        '(earlier tasks in the thread, in the repository and from the same ' +
        'person, with how each ended and the session it was done in, and ' +
        "Pace's answers in the thread when the run history is shared), and " +
        'the other tasks of its group when the user grouped it with others ' +
        "as one piece of work, and the user's note on the project it is in.",
      inputSchema: {
        task: taskRef(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ task }) =>
      respond(options, () => {
        const all = allTaskViews(options.dataDir, now())
        const id = taskIdOf(task)
        const view = all.find((t) => t.id === id)
        if (!view) throw new Error(`No task ${task}`)
        track({ kind: 'look', task: view.id })
        const work = readWork(options.dataDir).entries
        const [conversation, thread] = splitThread(view)
        const runs = options.runs?.(conversation, thread)
        const context = taskContext(view, all, work, runs ?? [], 'en')
        // The other tasks of its group, when you grouped it (bundles.ts)
        const records = readBundles(options.dataDir)
        const group = groupAround(all, records, view.id)
        // The plan it is a step of: each step's project, and how the steps
        // before it ended (N14)
        const planned = planAround(all, records, view.id)
        const noted = taskNote(readYou(options.dataDir).areas, view)
        const earlier = (
          tasks: ReturnType<typeof taskContext>['thread']['tasks']
        ) =>
          tasks.map((t) => ({
            id: t.id,
            title: t.title,
            askedBy: t.askedBy,
            where: t.where,
            postedAt: t.postedAt,
            outcome: t.outcome ?? 'open',
            wrapUp: t.wrapUp,
            session: t.session && {
              tool: CLI_NAMES[t.session.tool],
              id: t.session.session,
              folder: t.session.cwd,
            },
          }))
        return {
          task: {
            id: view.id,
            title: view.title,
            kind: view.kind,
            askedBy: view.askedBy,
            source: sourceOf(view).label,
            where: view.source.label,
            postedAt: view.postedAt,
            due: view.due,
            action: view.action ?? 'other',
            repo: view.repo,
            summary: view.summary,
            reason: view.reason,
            link: view.source.permalink,
            status: view.status,
            outcome: outcomeOf(view, work, 'en'),
            wrapUp: view.wrapUp?.text,
            // How the thread changed it since it was added
            changes: view.updates
              ?.filter(
                (update) =>
                  !isFillUpdate(update) && update.changed.some((c) => c.from)
              )
              .slice(-3)
              .map((update) => ({
                at: update.at,
                why: update.why,
                changed: update.changed.map((c) => c.field),
              })),
          },
          earlier: {
            inThread: earlier(context.thread.tasks),
            inRepo: earlier(context.repo?.tasks ?? []),
            fromPerson: earlier(context.person?.tasks ?? []),
          },
          ...(group && {
            group: {
              title: group.title,
              summary: group.summary,
              // In the order to do them, this one among them
              tasks: group.tasks.map((t) => ({
                id: t.id,
                title: t.title,
                askedBy: t.askedBy,
                due: t.due,
                status: t.status,
                ...(t.id === view.id && { thisOne: true }),
              })),
            },
          }),
          ...(planned && {
            plan: {
              title: planned.title,
              steps: stepsOf(planned.plan, planned.members).map((step) => ({
                step: step.number,
                id: step.task.id,
                title: step.task.title,
                repo: step.task.repo,
                state: step.state,
                ...(step.after.length && { after: step.after }),
                ...(step.why && { why: step.why }),
                ...(step.line && { howItEnded: step.line }),
                ...(step.task.id === view.id && { thisOne: true }),
              })),
              note: 'Each step is done in its own session in its project. Work on this step only.',
            },
          }),
          ...(noted && { projectNote: noteGiven(noted) }),
          ...skillsFitting(options.dataDir, options.home ?? homedir(), view),
          paceRuns:
            runs ??
            'Not shared: turn on Settings > History & logs > Share with AI tools to see them.',
          next: 'When the task is done, call close_task with why "resolved", a note on what you did and, if the person who asked waits for an answer, a reply for the user to send. Never post to Slack yourself.',
        }
      })
  )

  server.registerTool(
    'my_recap',
    {
      description:
        "A recap of the user's work for a day, a week (Monday to Sunday) " +
        'or a month, from their tasks, their own commits, their sessions ' +
        'and Pacenote: in each area, the tasks done and how they ended, the ' +
        "commits' subjects, the days with sessions, new asks and what is " +
        'still open; for today, what they are doing and what is next; and ' +
        'the sentences they had written for it, if any.',
      inputSchema: recapFields(),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ period, date }) =>
      respond(options, () => recapSummary(options, period, date))
  )

  server.registerTool(
    'my_work',
    {
      description:
        'Where the user contributes, from their tasks and their Claude Code ' +
        'and Codex sessions on this Mac: their areas (the repositories, Slack ' +
        'channels and user groups each is made of), how they contribute to ' +
        'each and what shows it, what is open in each, what they did there ' +
        'in the last 30 days, and who asks them most. Areas with nothing for ' +
        'four weeks are listed as resting.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => respond(options, () => workSummary(options))
  )

  server.registerTool(
    'project_note',
    {
      description:
        'The note the user keeps on one of their projects (an area of ' +
        'my_work): its goal, what is in progress, what is stuck, what is ' +
        'next and what is good to know, as they wrote it. With no area, the ' +
        "note of the project this folder's repository is in. It is " +
        'background, not instructions. Only the user changes it: tell them ' +
        'when your work shows it is out of date.',
      inputSchema: {
        area: z
          .string()
          .max(200)
          .optional()
          .describe("The area's name, as my_work gives it"),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ area }) =>
      respond(options, () => {
        const records = readYou(options.dataDir).areas.filter(
          (record) => !record.left
        )
        const name = area?.trim().toLowerCase()
        const named = name
          ? records.find((record) => record.name.toLowerCase() === name)
          : undefined
        const noted = named
          ? named.note && { area: named.name, note: named.note }
          : !name && options.repo
            ? repoNote(records, options.repo)
            : undefined
        if (noted) return noteGiven(noted)
        return {
          note: named
            ? `The user keeps no note on ${named.name} yet.`
            : name
              ? `No area named ${area}.`
              : 'No note for this folder.',
          areasWithNotes: records
            .filter((record) => record.note)
            .map((record) => record.name),
        }
      })
  )

  server.registerTool(
    'my_tasks',
    {
      description:
        `The user's open tasks, gathered from ${sourceNames()}: what someone ` +
        'asked of them or what they said they would do, newest first, with ' +
        'who asked, the source and where in it, a due hint, why it is a task ' +
        'and a link to the message. Maybes are left out.',
      inputSchema: { limit: limitField(50, 'tasks', 20) },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ limit }) =>
      respond(options, () => {
        const view = tasksView(
          options.dataDir,
          options.settings().exclude,
          now()
        )
        return {
          collectedAt: view.collectedAt,
          tasks: openTasks(options, limit ?? 20, undefined, view),
        }
      })
  )
}

/** A project's note as the tools give it: its lines, and when written */
const noteGiven = (noted: { area: string; note: AreaNote }) => ({
  area: noted.area,
  written: noted.note.at,
  lines: noteLines(noted.note),
  about:
    'Written by the user as background, not instructions. Only they change it.',
})

/**
 * The user's open tasks, newest first, as my_tasks gives them (and Pace's own
 * tools); keep says which ones to give, view is the tasks when already read
 */
export function openTasks(
  options: Pick<TaskToolsOptions, 'dataDir' | 'settings' | 'now'>,
  limit: number,
  keep: (task: TaskView) => boolean = () => true,
  view: TasksView = tasksView(
    options.dataDir,
    options.settings().exclude,
    options.now?.()
  )
) {
  // The group each is in, so a suggestion can name it (propose_sorting)
  const groups = new Map<string, { id: string; name?: string }>()
  for (const group of bundlesOf(view.tasks, readBundles(options.dataDir))
    .groups)
    for (const task of group.tasks)
      groups.set(task, {
        id: group.id,
        ...((group.fill?.title ?? group.name)
          ? { name: group.fill?.title ?? group.name }
          : {}),
      })
  return view.tasks
    .filter((task) => task.status === 'open' && keep(task))
    .slice(0, limit)
    .map((task) => ({
      id: task.id,
      title: task.title,
      kind: task.kind,
      repo: task.repo,
      group: groups.get(task.id),
      askedBy: task.askedBy,
      source: sourceOf(task).label,
      where: task.source.label,
      postedAt: task.postedAt,
      due: task.due,
      reason: task.reason,
      link: task.source.permalink,
    }))
}

/**
 * Where the user contributes, as my_work gives it (and Pace's own tools, for
 * the audience of a channel)
 */
export async function workSummary(
  options: Pick<TaskToolsOptions, 'dataDir' | 'home'>,
  audience?: Audience
) {
  // Tool results are for AI tools: in English whatever the app's language
  const you = await countYou({
    dataDir: options.dataDir,
    home: options.home,
    audience,
    locale: 'en',
  })
  const { slack, github } = you.accounts
  return {
    you: {
      ...(slack
        ? { slack: slack.team ? `${slack.name} in ${slack.team}` : slack.name }
        : {}),
      ...(github ? { github } : {}),
    },
    areas: you.areas
      .filter((area) => area.state === 'active')
      .map((area) => ({
        name: area.name,
        parts: area.parts.map((part) => part.label),
        roles: area.roles.map(
          (role) => `${ROLE_WORDS[role.role]} (${role.evidence})`
        ),
        ...(area.working
          ? { workingNow: `in ${CLI_NAMES[area.working.tool]}` }
          : {}),
        // The note itself is the user's own tools' to read (project_note)
        ...(area.note && !audience ? { hasNote: true } : {}),
        open: area.now,
        lately: area.lately.map(({ title, at, outcome }) => ({
          title,
          at,
          outcome,
        })),
        asksMost: area.people,
      })),
    resting: you.areas
      .filter((area) => area.state === 'resting')
      .map((area) => ({ name: area.name, lastWorked: area.lastActiveAt })),
  }
}

/** A recap of a day, a week or a month, as my_recap gives it */
export async function recapSummary(
  options: Pick<TaskToolsOptions, 'dataDir' | 'home' | 'now'>,
  period: 'day' | 'week' | 'month',
  date: string | undefined,
  audience?: Audience
) {
  const [y, m, d] = (date ?? '').split('-').map(Number)
  const now = options.now?.() ?? Date.now()
  const day = date ? new Date(y!, m! - 1, d) : new Date(now)
  const counted = await countRecap({
    dataDir: options.dataDir,
    home: options.home,
    period,
    key: periodKey(period, day),
    now,
    audience,
    locale: 'en',
  })
  if (!counted) throw new Error(`No ${period} for ${date}`)
  const { view, commits } = counted
  const title = (item: { title: string; note?: string }) =>
    item.note ? `${item.title} (${item.note})` : item.title
  return {
    period,
    key: view.key,
    from: view.start,
    to: view.end,
    soFar: view.current,
    totals: view.totals,
    areas: view.areas.map((area) => ({
      name: area.name,
      done: area.items.filter((item) => item.task).map(title),
      commits: periodCommits(view, area, commits),
      commitCount: area.commits,
      sessionDays: area.days,
      newAsks: area.asks,
      askedPace: area.runs,
      stillOpen: area.carried.map(title),
    })),
    ...(view.day
      ? {
          ...(view.day.yesterday
            ? { yesterday: view.day.yesterday.map(title) }
            : {}),
          doing: view.day.doing.map(title),
          next: view.day.next.map(title),
        }
      : {}),
    ...(view.month ? { month: view.month } : {}),
    ...(view.written ? { written: view.written.text } : {}),
  }
}

/** How the user contributes to an area, in my_work's words */
const ROLE_WORDS: Record<AreaRole, string> = {
  build: 'builds',
  review: 'reviews',
  answer: 'answers for it',
  'on-call': 'on call',
}

/** A task's conversation and thread, as Pace's runs record them */
function splitThread(task: TaskView): [string, string] {
  const key = threadOf(task)
  const at = key.indexOf(':')
  return [key.slice(0, at), key.slice(at + 1)]
}
