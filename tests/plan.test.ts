import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { describe, expect, it, vi } from 'vitest'
import { planChain } from '../apps/desktop/src/ipc/plan-chain.js'
import { handoffPrompt, planFor } from '../apps/desktop/src/handoff.js'
import { sortingOf } from '../src/pace/todo.js'
import { createLogger } from '../src/logger.js'
import { handedParts } from '../src/sessions/handed.js'
import {
  bundlesOf,
  cleanBundles,
  planAround,
  planBundle,
  readBundles,
  setPlanChain,
} from '../src/tasks/bundles.js'
import { taskContext } from '../src/tasks/context.js'
import { saveRepo } from '../src/tasks/folders.js'
import { registerTaskTools } from '../src/tasks/mcp.js'
import {
  cleanPlan,
  planSteps,
  stepsOf,
  unblockedBy,
  wrapLine,
} from '../src/tasks/plan.js'
import { allTaskViews } from '../src/tasks/store.js'
import type { TaskView } from '../src/tasks/types.js'
import { addWork } from '../src/tasks/work.js'
import { addTasks, closeTask } from '../src/tasks/write.js'
import { connectClient } from './helpers/mcp.js'
import { tempDir } from './helpers/temp.js'

const root = tempDir('pacenote-plan-')
const settings = { on: true, dms: false, exclude: [] }
const log = createLogger('error', 'plan', [])

/** Three tasks in three repositories: payments, checkout-web, runbooks */
function threeTasks(name: string) {
  const data = path.join(root, name)
  const repos = ['Ashon/payments', 'Ashon/checkout-web', 'Ashon/runbooks']
  const { added } = addTasks(
    data,
    repos.map((repo, k) => ({
      title: `Step task ${k + 1}`,
      asked_by: 'mina',
      where: '#payments',
      link: `https://acme.slack.com/archives/C0PAY/p${Math.floor(Date.now() / 1000) - k}000100`,
      confidence: 'sure' as const,
      repo,
    })),
    { settings }
  )
  return { data, ids: added.map((task) => task.id) as [string, string, string] }
}

const view = (id: string, status: TaskView['status'] = 'open') =>
  ({ id, status, title: id }) as TaskView

describe('plans', () => {
  it('keeps steps that make sense, each after the one before it by default', () => {
    expect(
      planSteps([
        { task: 'a' },
        { task: 'b' },
        { task: 'c', after: ['a', 'zz'] },
        { task: 'd', after: [] },
        { task: 'a' },
      ])
    ).toEqual([
      { task: 'a', after: [] },
      { task: 'b', after: ['a'] },
      { task: 'c', after: ['a'] },
      { task: 'd', after: [] },
    ])
    // From the file or another Mac: steps of the group only, no loops
    expect(
      cleanPlan(
        {
          steps: [
            { task: 'a', after: ['b'] },
            { task: 'b', after: ['a'] },
            { task: 'x' },
          ],
          chain: true,
          by: 'pace',
          last: [
            { task: 'b', what: 'busy', at: '2026-12-11T00:00:00Z' },
            { task: 'b', what: 'nope', at: '2026-12-11T00:00:00Z' },
          ],
          at: '2026-12-11T00:00:00Z',
        },
        ['a', 'b']
      )
    ).toEqual({
      steps: [
        { task: 'a', after: [] },
        { task: 'b', after: ['a'] },
      ],
      chain: true,
      by: 'pace',
      last: [{ task: 'b', what: 'busy', at: '2026-12-11T00:00:00Z' }],
      at: '2026-12-11T00:00:00Z',
    })
    expect(cleanPlan({ steps: [{ task: 'a' }], at: 'x' }, ['a'])).toBe(
      undefined
    )
  })

  it('works out where each step stands, and what a wrap-up lets start', () => {
    const plan = {
      steps: planSteps([
        { task: 'a' },
        { task: 'b' },
        { task: 'c', after: ['a'] },
        { task: 'd', after: ['b', 'c'] },
      ]),
      at: '2026-12-11T00:00:00Z',
    }
    const done = {
      ...view('a', 'done'),
      wrapUp: { at: 'x', text: '- Shipped the webhook v2\nmore' },
    }
    const members = [done, view('b'), view('c'), view('d')]
    expect(
      stepsOf(plan, members).map((step) => [
        step.number,
        step.state,
        step.after,
        step.line,
      ])
    ).toEqual([
      [1, 'done', [], 'Shipped the webhook v2'],
      [2, 'next', [1], undefined],
      [3, 'next', [1], undefined],
      [4, 'waiting', [2, 3], undefined],
    ])
    expect(unblockedBy(plan, members, 'a').map((step) => step.task.id)).toEqual(
      ['b', 'c']
    )
    // d waits for c too
    expect(
      unblockedBy(
        plan,
        [done, view('b', 'done'), view('c'), view('d')],
        'b'
      ).map((step) => step.task.id)
    ).toEqual([])
    expect(wrapLine(view('x'))).toBeUndefined()
  })

  it('is a group with its tasks as steps, which an earlier version reads as a group', () => {
    const { data, ids } = threeTasks('store')
    const [a, b, c] = ids
    const id = planBundle(data, {
      title: 'Webhook v2',
      steps: [{ task: c }, { task: a }, { task: b, after: [c] }],
      by: 'pace',
    })
    expect(typeof id).toBe('string')
    const records = readBundles(data)
    const record = records[id as string]!
    expect(record).toMatchObject({ state: 'grouped', name: 'Webhook v2' })
    expect(record.plan?.steps).toEqual([
      { task: c, after: [] },
      { task: a, after: [c] },
      { task: b, after: [c] },
    ])
    // The plan's order is the group's
    const tasks = allTaskViews(data)
    expect(bundlesOf(tasks, records).groups[0]!.tasks).toEqual([c, a, b])
    // Without the field, a plain group
    const plain = { ...record } as Record<string, unknown>
    delete plain.plan
    expect(cleanBundles({ [id as string]: plain })[id as string]!.plan).toBe(
      undefined
    )
    expect(setPlanChain(data, id as string, true)).toBe(true)
    expect(readBundles(data)[id as string]!.plan?.chain).toBe(true)
    expect(planAround(tasks, readBundles(data), a)?.title).toBe('Webhook v2')
    expect(
      planBundle(data, { title: 'x', steps: [{ task: a }] })
    ).toMatchObject({ refused: expect.any(String) })
  })

  it('hands a step its plan, how the steps before it ended, and reads it back as a card', () => {
    const { data, ids } = threeTasks('handoff')
    const [a, b, c] = ids
    planBundle(data, {
      title: 'Webhook v2',
      steps: [{ task: a }, { task: b }, { task: c }],
    })
    closeTask(data, a, 'resolved', new Date(), {
      wrapUp: 'Webhook v2 is live behind a flag',
    })
    const plan = planFor(data, b)
    expect(plan).toMatchObject({ title: 'Webhook v2', step: 2 })
    const tasks = allTaskViews(data)
    const task = tasks.find((each) => each.id === b)!
    const prompt = handoffPrompt(task, taskContext(task, tasks, [], [], 'en'), {
      marker: 'm1',
      planFirst: true,
      tool: 'claude',
      plan,
    })
    expect(prompt).toContain(
      'This task is step 2 of 3 of the user\'s plan "Webhook v2" across projects.'
    )
    expect(prompt).toContain(
      'Step 1 (Ashon/payments, done): Step task 1 | How it ended: Webhook v2 is live behind a flag'
    )
    const card = handedParts(prompt).find((part) => part.kind === 'plan')
    expect(card).toEqual({
      kind: 'plan',
      title: 'Webhook v2',
      step: 2,
      total: 3,
      steps: [
        {
          number: 1,
          state: 'done',
          title: 'Step task 1',
          repo: 'Ashon/payments',
          line: 'Webhook v2 is live behind a flag',
        },
        {
          number: 3,
          state: 'later',
          title: 'Step task 3',
          repo: 'Ashon/runbooks',
        },
      ],
    })
    // Not a step: no plan
    expect(planFor(data, 'nope')).toBeUndefined()
  })

  it('starts the next step when you wrap one up with the switch on, unless its folder is busy', () => {
    const { data, ids } = threeTasks('chain')
    const [a, b, c] = ids
    const id = planBundle(data, {
      title: 'Webhook v2',
      steps: [{ task: a }, { task: b }, { task: c, after: [a] }],
    }) as string
    const checkout = path.join(root, 'checkout-web')
    mkdirSync(checkout, { recursive: true })
    saveRepo(data, 'Ashon/checkout-web', checkout)
    const begin = vi.fn(() => ({ id: 'claude:s2' }))
    let busy = false
    const chain = planChain({
      dataDir: data,
      log,
      on: () => true,
      planFirst: () => true,
      busy: () => busy,
      begin,
    })
    closeTask(data, a, 'resolved', new Date(), { wrapUp: 'Done in payments' })
    // Off: nothing starts
    chain(a)
    expect(begin).not.toHaveBeenCalled()
    setPlanChain(data, id, true)
    busy = true
    chain(a)
    expect(begin).not.toHaveBeenCalled()
    const last = () => readBundles(data)[id]!.plan?.last
    // checkout-web's folder is busy, runbooks has none: both said
    expect(last()).toMatchObject([
      { task: b, what: 'busy' },
      { task: c, what: 'folder' },
    ])
    busy = false
    chain(a)
    expect(begin).toHaveBeenCalledTimes(1)
    const [task, folder, message] = begin.mock.calls[0]! as unknown as [
      TaskView,
      string,
      { prompt: string },
    ]
    expect(task.id).toBe(b)
    expect(folder).toBe(checkout)
    expect(message.prompt).toContain('How it ended: Done in payments')
    // In place of what the wrap-up before said
    expect(last()).toMatchObject([
      { task: b, what: 'started', session: 'claude:s2' },
      { task: c, what: 'folder' },
    ])
  })

  it('lets Pace suggest a plan, and see the sessions in each project', async () => {
    const { data, ids } = threeTasks('mcp')
    const [a, b, c] = ids
    expect(
      sortingOf({
        plan: {
          title: 'Webhook v2',
          steps: [{ task: a }, { task: b, after: [a, 'zz'] }, { task: b }],
        },
      })
    ).toEqual({
      groups: [],
      close: [],
      plan: {
        title: 'Webhook v2',
        steps: [{ task: a }, { task: b, after: [a] }],
      },
    })
    expect(sortingOf({ plan: { title: 'x', steps: [{ task: a }] } })).toBe(
      undefined
    )
    planBundle(data, { title: 'Webhook v2', steps: [{ task: a }, { task: b }] })
    addWork(data, {
      kind: 'session',
      id: 'w1',
      task: b,
      tool: 'claude',
      session: 's1',
      cwd: '/w/checkout-web',
      startedAt: new Date().toISOString(),
    })
    const server = new McpServer({ name: 'pacenote', version: 'test' })
    registerTaskTools(server, { dataDir: data, settings: () => settings })
    const client = await connectClient(server)
    const call = async (name: string, args: object) => {
      const result = await client.callTool({ name, arguments: { ...args } })
      return {
        error: result.isError === true,
        text: (result.content as { text: string }[])[0]!.text,
      }
    }
    expect(
      (
        await call('propose_sorting', {
          plan: { title: 'P', steps: [{ task: a }, { task: 'nope' }] },
        })
      ).text
    ).toContain('No open task nope')
    expect(
      (
        await call('propose_sorting', {
          plan: { title: 'P', steps: [{ task: c }, { task: a }] },
        })
      ).error
    ).toBe(false)
    const sessions = JSON.parse((await call('project_sessions', {})).text) as {
      projects: { project: string; sessions: object[] }[]
    }
    expect(sessions.projects).toEqual([
      {
        project: 'Ashon/checkout-web',
        sessions: [
          expect.objectContaining({
            task: { id: b, title: 'Step task 2', status: 'open' },
            tool: 'Claude Code',
            folder: '/w/checkout-web',
            plan: { title: 'Webhook v2', step: 2, of: 2 },
          }),
        ],
      },
    ])
    expect(
      JSON.parse((await call('project_sessions', { project: 'runbooks' })).text)
    ).toMatchObject({ projects: [] })
    const context = JSON.parse(
      (await call('task_context', { task: b })).text
    ) as { plan: { title: string; steps: object[] } }
    expect(context.plan.title).toBe('Webhook v2')
    expect(context.plan.steps[1]).toMatchObject({
      step: 2,
      id: b,
      state: 'waiting',
      after: [1],
      thisOne: true,
    })
  })
})
