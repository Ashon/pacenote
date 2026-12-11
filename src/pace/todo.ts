import { mkdirSync } from 'node:fs'
import path from 'node:path'
import type { McpLaunch } from '../history/mcp-clients.js'
import type { Locale } from '../i18n/locale.js'
import type { HostLimits } from '../sessions/live.js'
import { inUserLanguage } from '../tasks/prompts.js'

/**
 * Pace on Todo (N6–N8, N10, N15): one conversation that reads all your open
 * tasks, your projects and their notes, and suggests how to sort them, as
 * cards you apply. It is a Claude Code session Pacenote runs like any other,
 * in a folder of its own inside Pacenote's data folder, with no repository,
 * no tools of Claude Code's own and only Pacenote's MCP server, its reading
 * tools and propose_sorting: it reads and suggests, and changes nothing. It
 * runs only when you send it something; closing it ends it, and what lasts is
 * in your notes and groups. Pace in a Slack channel is another thing, and
 * does not need to be on.
 */

/** Its folder, inside Pacenote's data folder */
export const PACE_FOLDER = 'pace'

export const paceFolder = (dataDir: string) => path.join(dataDir, PACE_FOLDER)

/** Its folder, made when missing */
export function makePaceFolder(dataDir: string): string {
  const folder = paceFolder(dataDir)
  mkdirSync(folder, { recursive: true })
  return folder
}

/** Whether a session's folder is Pace's */
export const isPaceFolder = (dataDir: string, cwd: string) =>
  path.resolve(cwd) === path.resolve(paceFolder(dataDir))

/** The tools of Pacenote's server it may use: reading, and suggesting */
export const PACE_TOOLS = [
  'my_tasks',
  'my_work',
  'my_recap',
  'task_context',
  'project_note',
  'project_sessions',
  'propose_sorting',
] as const

/** Those it may never use: each changes your tasks or reads Slack */
export const PACE_NEVER = [
  'add_tasks',
  'add_followup',
  'close_task',
  'update_task',
  'wrap_up_task',
  'collect_context',
] as const

const tool = (name: string) => `mcp__pacenote__${name}`

/**
 * What its Claude Code runs with: no settings of yours, no MCP server but
 * Pacenote's, no tool of Claude Code's own but finding Pacenote's
 */
export function paceLimits(launch: McpLaunch): HostLimits {
  return {
    args: [
      '--setting-sources',
      'project',
      '--strict-mcp-config',
      '--mcp-config',
      JSON.stringify({
        mcpServers: { pacenote: { type: 'stdio', ...launch } },
      }),
      '--tools',
      'ToolSearch',
      '--allowedTools',
      'ToolSearch',
      ...PACE_TOOLS.map(tool),
    ],
    disallow: PACE_NEVER.map(tool),
  }
}

/** Its name in the lists: Pace, and what you asked first */
export const paceName = (said: string) =>
  `Pace: ${said.replace(/\s+/g, ' ').trim()}`.slice(0, 80)

/**
 * Its first message: who it is, what it looks at (everything, or one
 * project), what it never does, then what you typed
 */
export function paceFirstMessage(
  said: string,
  locale: Locale,
  area?: string
): string {
  return [
    '<pace-on-todo>',
    'You are Pace, who sorts out the user’s tasks with them in Pacenote. ' +
      'The user contributes to several projects, and their open tasks come ' +
      'in mixed: help them see which are one piece of work, which are ' +
      'background to another, what comes first, and which are done or no ' +
      'longer theirs.',
    area
      ? `Look at the project "${area}" (an area of my_work) first: its open ` +
        'tasks, its note (project_note) and what is next there. Other ' +
        'projects only where they touch it.'
      : 'Look at all of their open tasks (my_tasks), their projects ' +
        '(my_work) and each project’s note (project_note).',
    'How you work:',
    '- Read with Pacenote’s tools. You open no repository and run nothing: ' +
      'that is the work sessions’ job.',
    '- You change nothing yourself. To suggest grouping tasks, putting one ' +
      'with a group as its background, or closing tasks, call ' +
      'propose_sorting: the user sees it as a card and applies the lines ' +
      'they want. Do not repeat the card in words; say in a line or two why.',
    '- Order is advice: say what comes first and why (due dates, who waits, ' +
      'each project’s Next and Stuck).',
    '- When work has to go across projects in an order (a change in one ' +
      'that another needs), suggest a plan in propose_sorting: its tasks as ' +
      'steps in order, each after the steps it waits for. The user starts ' +
      'a session for each step in its project; you do not start them. ' +
      'project_sessions tells which sessions are open in each project.',
    '- Groups may cross projects. Name a task by its title, never its id.',
    '- Keep it short. Ask when you are unsure what the user wants.',
    `- Write ${inUserLanguage(locale)}.`,
    '</pace-on-todo>',
    '',
    said.trim(),
  ].join('\n')
}

// ---------------------------------------------------------------------------
// What it suggests: propose_sorting's input, as the card shows it

export interface PaceGroupLine {
  /** What the group is about, in a few words */
  title: string
  /** The tasks to group, by id: two or more, or one with into */
  tasks: string[]
  why?: string
  /** A group they go with, by id: background to it */
  into?: string
}

export interface PaceCloseLine {
  task: string
  /** done: it is done; dismissed: no longer the user's to do */
  as: 'done' | 'dismissed'
  why?: string
}

/** Work across projects as steps in order (board V5) */
export interface PacePlanLine {
  title: string
  /** In order: a task each, after the steps it waits for (by task id) */
  steps: { task: string; after?: string[]; why?: string }[]
  why?: string
}

export interface PaceSorting {
  groups: PaceGroupLine[]
  close: PaceCloseLine[]
  plan?: PacePlanLine
}

/** A group of this many tasks at most */
export const GROUP_TASKS = 12
/** This many lines of each kind at most */
export const SORTING_LINES = 12
const WHY_CHARS = 200
const TITLE_CHARS = 80

const text = (value: unknown, chars: number) =>
  typeof value === 'string' && value.trim()
    ? value.trim().slice(0, chars)
    : undefined
const ids = (value: unknown) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.filter(
            (id): id is string => typeof id === 'string' && !!id.trim()
          )
        ),
      ].slice(0, GROUP_TASKS)
    : []

/**
 * A suggestion as its card shows it, from the tool's input as the session's
 * log has it; undefined when there is nothing in it to apply
 */
export function sortingOf(input: unknown): PaceSorting | undefined {
  if (!input || typeof input !== 'object') return undefined
  const { groups, close, plan } = input as Record<string, unknown>
  const sorting: PaceSorting = {
    groups: (Array.isArray(groups) ? groups : [])
      .flatMap((line: unknown): PaceGroupLine[] => {
        const each = (line ?? {}) as Record<string, unknown>
        const tasks = ids(each.tasks)
        const into = text(each.into, 100)
        const title = text(each.title, TITLE_CHARS)
        if (!title || tasks.length < (into ? 1 : 2)) return []
        const why = text(each.why, WHY_CHARS)
        return [
          { title, tasks, ...(why ? { why } : {}), ...(into ? { into } : {}) },
        ]
      })
      .slice(0, SORTING_LINES),
    close: (Array.isArray(close) ? close : [])
      .flatMap((line: unknown): PaceCloseLine[] => {
        const each = (line ?? {}) as Record<string, unknown>
        const task = text(each.task, 200)
        if (!task) return []
        const why = text(each.why, WHY_CHARS)
        return [
          {
            task,
            as: each.as === 'dismissed' ? 'dismissed' : 'done',
            ...(why ? { why } : {}),
          },
        ]
      })
      .slice(0, SORTING_LINES),
  }
  const planned = planOf(plan)
  if (planned) sorting.plan = planned
  return sorting.groups.length || sorting.close.length || sorting.plan
    ? sorting
    : undefined
}

/** A plan line, with two steps or more; each waits only for steps before it */
function planOf(value: unknown): PacePlanLine | undefined {
  const plan = (value ?? undefined) as Record<string, unknown> | undefined
  const title = text(plan?.title, TITLE_CHARS)
  if (!title || !Array.isArray(plan?.steps)) return undefined
  const seen: string[] = []
  const steps = plan.steps
    .flatMap((raw: unknown): PacePlanLine['steps'] => {
      const step = (raw ?? {}) as Record<string, unknown>
      const task = text(step.task, 200)
      if (!task || seen.includes(task)) return []
      const after = Array.isArray(step.after)
        ? ids(step.after).filter((id) => seen.includes(id))
        : undefined
      seen.push(task)
      const why = text(step.why, WHY_CHARS)
      return [{ task, ...(after && { after }), ...(why && { why }) }]
    })
    .slice(0, GROUP_TASKS)
  if (steps.length < 2) return undefined
  const why = text(plan.why, WHY_CHARS)
  return { title, steps, ...(why && { why }) }
}

/** Whether a session step is Pace's suggestion, by its tool's name */
export const isSortingStep = (name: string) =>
  name === tool('propose_sorting') || name === 'propose_sorting'
