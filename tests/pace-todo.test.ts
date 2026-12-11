import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { describe, expect, it } from 'vitest'
import {
  isPaceFolder,
  isSortingStep,
  PACE_NEVER,
  paceFirstMessage,
  paceFolder,
  paceLimits,
  paceName,
  sortingOf,
} from '../src/pace/todo.js'
import { hostArgs } from '../src/sessions/live.js'
import { sessionsView } from '../src/sessions/view.js'
import { bundleTasks } from '../src/tasks/bundles.js'
import { registerTaskTools } from '../src/tasks/mcp.js'
import { addTasks } from '../src/tasks/write.js'
import { connectClient } from './helpers/mcp.js'
import { tempDir } from './helpers/temp.js'

const root = tempDir('pacenote-pace-todo-')
const launch = { command: '/app/node', args: ['/app/mcp.mjs'], env: {} }

describe('Pace on Todo', () => {
  it('runs in its own folder with only Pacenote’s reading tools', () => {
    const data = path.join(root, 'folder')
    expect(isPaceFolder(data, `${paceFolder(data)}/`)).toBe(true)
    expect(isPaceFolder(data, data)).toBe(false)
    const args = hostArgs(
      's1',
      { kind: 'new', name: 'Pace' },
      paceLimits(launch)
    )
    // No settings or MCP servers of yours, no tools of Claude Code's own
    expect(args).toEqual(
      expect.arrayContaining([
        '--setting-sources',
        'project',
        '--strict-mcp-config',
        '--tools',
        'ToolSearch',
        'mcp__pacenote__my_tasks',
        'mcp__pacenote__propose_sorting',
      ])
    )
    expect(JSON.parse(args[args.indexOf('--mcp-config') + 1]!)).toEqual({
      mcpServers: { pacenote: { type: 'stdio', ...launch } },
    })
    // What changes your tasks is never allowed, whatever mode you pick
    const never = args.slice(args.indexOf('--disallowedTools') + 1)
    expect(never).toEqual([
      'AskUserQuestion',
      ...PACE_NEVER.map((name) => `mcp__pacenote__${name}`),
    ])
    expect(args.indexOf('--allowedTools')).toBeLessThan(
      args.indexOf('--disallowedTools')
    )
    // Any other session runs as before
    expect(hostArgs('s1', { kind: 'new' })).not.toContain('--strict-mcp-config')
  })

  it('starts with who it is, what it looks at and what you typed', () => {
    const all = paceFirstMessage('  Sort it out  ', 'ko')
    expect(all).toContain('<pace-on-todo>')
    expect(all).toContain('propose_sorting')
    expect(all).toContain('Korean')
    expect(all.endsWith('\nSort it out')).toBe(true)
    expect(all).toContain('all of their open tasks')
    expect(paceFirstMessage('Next?', 'en', 'Payments')).toContain(
      'Look at the project "Payments"'
    )
    expect(paceName('흩어진   일을\n정리해 줘')).toBe(
      'Pace: 흩어진 일을 정리해 줘'
    )
    expect(paceName('x'.repeat(200))).toHaveLength(80)
  })

  it('reads a suggestion for its card, leaving out what cannot apply', () => {
    expect(
      sortingOf({
        groups: [
          { title: ' Refunds ', tasks: ['t1', 't2', 't1'], why: 'One flow' },
          { title: 'One task alone', tasks: ['t3'] },
          { title: 'Background', tasks: ['t3'], into: 'b-1' },
          { tasks: ['t1', 't2'] },
        ],
        close: [
          { task: 't4', as: 'dismissed' },
          { task: 't5' },
          { as: 'done' },
        ],
      })
    ).toEqual({
      groups: [
        { title: 'Refunds', tasks: ['t1', 't2'], why: 'One flow' },
        { title: 'Background', tasks: ['t3'], into: 'b-1' },
      ],
      close: [
        { task: 't4', as: 'dismissed' },
        { task: 't5', as: 'done' },
      ],
    })
    expect(sortingOf({ groups: [], close: [] })).toBeUndefined()
    expect(sortingOf('groups')).toBeUndefined()
    expect(isSortingStep('mcp__pacenote__propose_sorting')).toBe(true)
    expect(isSortingStep('mcp__pacenote__my_tasks')).toBe(false)
  })

  it('lists its sessions as a group of their own, first', () => {
    const now = Date.parse('2026-12-11T12:00:00Z')
    const view = sessionsView({
      now,
      dayStart: now - 12 * 3600_000,
      agents: [
        {
          session: 'p1',
          cwd: '/data/pace',
          busy: true,
          where: 'pacenote',
          startedAt: new Date(now - 60_000).toISOString(),
        },
        {
          session: 'w1',
          cwd: '/w/payments',
          busy: true,
          where: 'pacenote',
          startedAt: new Date(now).toISOString(),
        },
      ],
      logged: [],
      repos: new Map([['/w/payments', { id: 'r', name: 'Ashon/payments' }]]),
      areas: [],
      tasks: new Map(),
      pace: '/data/pace/',
    })
    expect(view.open.map((group) => [group.key, group.name])).toEqual([
      ['pace', 'Pace'],
      ['repo:r', 'payments'],
    ])
  })

  it('suggests with propose_sorting, which checks what it names and changes nothing', async () => {
    const data = path.join(root, 'data')
    const settings = { on: true, dms: false, exclude: [] }
    const { added } = addTasks(
      data,
      [1, 2, 3].map((k) => ({
        title: `Task ${k}`,
        asked_by: 'mina',
        where: '#payments',
        link: `https://acme.slack.com/archives/C0PAY/p${Math.floor(Date.now() / 1000) - k}000100`,
        confidence: 'sure' as const,
        repo: k === 3 ? 'Ashon/runbooks' : 'Ashon/payments',
      })),
      { settings }
    )
    const [a, b, c] = added.map((task) => task.id)
    const group = bundleTasks(data, [a!, b!]) as string
    const server = new McpServer({ name: 'pacenote', version: 'test' })
    registerTaskTools(server, { dataDir: data, settings: () => settings })
    const client = await connectClient(server)
    const call = async (args: object) => {
      const result = await client.callTool({
        name: 'propose_sorting',
        arguments: { ...args },
      })
      return {
        error: result.isError === true,
        text: (result.content as { text: string }[])[0]!.text,
      }
    }
    // my_tasks names each task's group and repository, for it to suggest with
    const listed = JSON.parse(
      (
        (await client.callTool({ name: 'my_tasks', arguments: {} }))
          .content as { text: string }[]
      )[0]!.text
    ) as { tasks: { id: string; repo?: string; group?: { id: string } }[] }
    expect(listed.tasks.find((task) => task.id === a)).toMatchObject({
      repo: 'Ashon/payments',
      group: { id: group },
    })

    const shown = await call({
      groups: [{ title: 'Runbook too', tasks: [c], into: group }],
      close: [{ task: b, as: 'done', why: 'Merged' }],
    })
    expect(shown.error).toBe(false)
    expect(shown.text).toContain('Nothing has changed yet')
    expect(listed.tasks).toHaveLength(3)

    const wrong = await call({
      groups: [{ title: 'X', tasks: [a, 'nope'] }],
      close: [{ task: c, as: 'done' }],
    })
    expect(wrong).toMatchObject({ error: true })
    expect(wrong.text).toContain('No open task nope')
    expect(
      (await call({ groups: [{ title: 'Y', tasks: [c], into: 'b-0' }] })).text
    ).toContain('No group b-0')
    expect((await call({})).error).toBe(true)
  })
})
