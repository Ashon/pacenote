import type { TaskView } from './types.js'

/**
 * A plan: work across projects as a group of tasks with an order (board V5,
 * N12). It is no new object: a group (src/tasks/bundles.ts) with its tasks
 * as steps, each after the steps it waits for. A step is a task, and its
 * project is the task's repository; a session is opened for each step in
 * that project's folder (N13). A step is done once its task is closed, and
 * what its wrap-up said goes to the steps after it (N14).
 *
 * Kept as an optional field of the group's record in tasks-bundles.json:
 * an earlier Pacenote, here or on another Mac, reads a plain group. Pure, so
 * a device works the steps out the same way from what its Mac sends.
 */

export interface PlanStepRecord {
  /** The task, by id */
  task: string
  /** The steps it waits for, by task id: none, it may start now */
  after: string[]
  /** Why it comes here, as Pace said */
  why?: string
}

export interface BundlePlan {
  /** In order */
  steps: PlanStepRecord[]
  /**
   * Start the next step by itself (N9's switch): when you wrap a step up in
   * its session, a step that waited for it alone starts in its project
   */
  chain?: boolean
  /** Who made it: Pace's card, or you */
  by?: 'pace' | 'you'
  /**
   * What happened to each step the latest wrap-up let start, with the
   * switch on: its session started, or why it did not
   */
  last?: PlanLast[]
  at: string
}

export interface PlanLast {
  /** The step's task */
  task: string
  /** started: its session runs; busy: another session writes in its folder;
   * folder: its project has no folder yet; failed: it did not start */
  what: 'started' | 'busy' | 'folder' | 'failed'
  /** The session it started in, as its page's id ("claude:<uuid>") */
  session?: string
  at: string
}

export type StepState = 'done' | 'next' | 'waiting'

/** A step as the screen and the tools show it */
export interface PlanStep {
  task: TaskView
  /** 1-based */
  number: number
  state: StepState
  /** The numbers of the steps it waits for */
  after: number[]
  why?: string
  /** How it ended, in a line: its wrap-up's first line */
  line?: string
}

const STEP_WHY = 200
const WHATS: readonly PlanLast['what'][] = [
  'started',
  'busy',
  'folder',
  'failed',
]

const isTime = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value))

/** A plan that makes sense, from the file or another Mac; or none */
export function cleanPlan(
  value: unknown,
  tasks: readonly string[]
): BundlePlan | undefined {
  const plan = (value ?? undefined) as Record<string, unknown> | undefined
  if (!plan || !Array.isArray(plan.steps) || !isTime(plan.at)) return undefined
  const inGroup = new Set(tasks)
  const seen = new Set<string>()
  const steps: PlanStepRecord[] = []
  for (const raw of plan.steps) {
    const step = (raw ?? {}) as Record<string, unknown>
    if (typeof step.task !== 'string' || seen.has(step.task)) continue
    if (!inGroup.has(step.task)) continue
    // Only steps before it: a plan has no loops
    const after = Array.isArray(step.after)
      ? [
          ...new Set(
            step.after.filter(
              (id): id is string => typeof id === 'string' && seen.has(id)
            )
          ),
        ]
      : []
    seen.add(step.task)
    const why =
      typeof step.why === 'string' && step.why.trim()
        ? step.why.trim().slice(0, STEP_WHY)
        : undefined
    steps.push({ task: step.task, after, ...(why && { why }) })
  }
  if (steps.length < 2) return undefined
  const last = (Array.isArray(plan.last) ? plan.last : []).flatMap(
    (raw: unknown): PlanLast[] => {
      const each = (raw ?? {}) as Record<string, unknown>
      return typeof each.task === 'string' &&
        WHATS.includes(each.what as PlanLast['what']) &&
        isTime(each.at)
        ? [
            {
              task: each.task,
              what: each.what as PlanLast['what'],
              ...(typeof each.session === 'string' && {
                session: each.session,
              }),
              at: each.at,
            },
          ]
        : []
    }
  )
  return {
    steps,
    ...(plan.chain === true && { chain: true }),
    ...((plan.by === 'pace' || plan.by === 'you') && { by: plan.by }),
    ...(last.length > 0 && { last }),
    at: plan.at,
  }
}

/**
 * Steps as given (each after the one before it unless it says otherwise):
 * the record to keep, each waiting only for steps before it
 */
export function planSteps(
  given: readonly { task: string; after?: readonly string[]; why?: string }[]
): PlanStepRecord[] {
  const seen: string[] = []
  return given.flatMap((step) => {
    if (seen.includes(step.task)) return []
    const after = step.after
      ? [...new Set(step.after.filter((id) => seen.includes(id)))]
      : seen.slice(-1)
    seen.push(step.task)
    return [{ task: step.task, after, ...(step.why && { why: step.why }) }]
  })
}

/** A task's wrap-up in a line, for the steps after it */
export const wrapLine = (task: TaskView): string | undefined =>
  task.wrapUp?.text
    .split('\n')
    .map((line) => line.replace(/^[-*•\s]+/, '').trim())
    .find(Boolean)
    ?.slice(0, 240)

/**
 * The steps of a plan as they stand: done once a step's task is closed, next
 * once the steps it waits for are, else waiting. A task of the group the
 * plan does not name comes after it, as a step of its own; a step whose task
 * left the group is left out.
 */
export function stepsOf(
  plan: BundlePlan,
  members: readonly TaskView[]
): PlanStep[] {
  const byId = new Map(members.map((task) => [task.id, task]))
  const records: PlanStepRecord[] = [
    ...plan.steps.filter((step) => byId.has(step.task)),
    ...members
      .filter((task) => !plan.steps.some((step) => step.task === task.id))
      .map((task) => ({ task: task.id, after: [] })),
  ]
  const number = new Map(records.map((step, index) => [step.task, index + 1]))
  const done = (id: string) => byId.get(id)?.status !== 'open'
  return records.map((step) => {
    const task = byId.get(step.task)!
    const after = step.after.filter((id) => number.has(id))
    const line = done(task.id) ? wrapLine(task) : undefined
    return {
      task,
      number: number.get(step.task)!,
      state: done(task.id)
        ? 'done'
        : after.every(done)
          ? 'next'
          : ('waiting' as StepState),
      after: after.map((id) => number.get(id)!),
      ...(step.why && { why: step.why }),
      ...(line && { line }),
    }
  })
}

/**
 * The steps a wrap-up of this step lets start: next now, and waiting for it
 * among what they waited for
 */
export function unblockedBy(
  plan: BundlePlan,
  members: readonly TaskView[],
  taskId: string
): PlanStep[] {
  const steps = stepsOf(plan, members)
  const done = steps.find((step) => step.task.id === taskId)
  if (!done) return []
  return steps.filter(
    (step) => step.state === 'next' && step.after.includes(done.number)
  )
}

/** A plan as a step's session is handed it: this step, and the others */
export interface PlanGiven {
  title: string
  /** This step's number */
  step: number
  steps: {
    number: number
    /** done; now: open and may go; later: waits for others */
    state: 'done' | 'now' | 'later'
    title: string
    repo?: string
    /** How it ended, for a done step */
    line?: string
  }[]
}

/** The plan as a step's first message gives it; none when not a step */
export function planGiven(
  title: string,
  plan: BundlePlan,
  members: readonly TaskView[],
  taskId: string
): PlanGiven | undefined {
  const steps = stepsOf(plan, members)
  const step = steps.find((each) => each.task.id === taskId)
  if (!step) return undefined
  return {
    title,
    step: step.number,
    steps: steps.map((each) => ({
      number: each.number,
      state:
        each.state === 'done'
          ? 'done'
          : each.state === 'next'
            ? 'now'
            : 'later',
      title: each.task.title.replace(/\s+/g, ' ').trim(),
      ...(each.task.repo && { repo: each.task.repo }),
      ...(each.line && { line: each.line.replace(/\s+/g, ' ') }),
    })),
  }
}
