import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Desktop } from '../apps/desktop/src/ipc/context.js'
import type { Ipc, Run } from '../apps/desktop/src/ipc/gate.js'
import type { TaskView } from '../src/tasks/types.js'
import { readWork, workFor } from '../src/tasks/work.js'
import { addTasks } from '../src/tasks/write.js'
import { tempDir } from './helpers/temp.js'

// The window's Electron side is not here: the handlers are called directly.
// electron resolves from the desktop app only, so the mock names that file.
const ELECTRON = vi.hoisted(() =>
  process
    .getBuiltinModule('node:module')
    .createRequire(new URL('../apps/desktop/package.json', import.meta.url))
    .resolve('electron')
)
const clipboard = vi.hoisted(() => ({
  writeText: vi.fn<(text: string) => Promise<void>>(async () => {}),
}))
vi.mock(ELECTRON, () => ({
  clipboard,
  shell: { openExternal: vi.fn(async () => {}), openPath: vi.fn() },
}))
// A session is not opened for real: what it would open is recorded.
const opened = vi.hoisted(() => [] as { tool: string; folder: string }[])
vi.mock('../apps/desktop/src/handoff.js', async (original) => ({
  ...(await original<typeof import('../apps/desktop/src/handoff.js')>()),
  openSession: vi.fn(
    async (
      _options: unknown,
      task: TaskView,
      _context: string,
      tool: string,
      folder: string
    ) => {
      opened.push({ tool, folder })
      return {
        entry: {
          id: `work-${opened.length}`,
          kind: 'session',
          task: task.id,
          tool,
          folder,
          cwd: folder,
          startedAt: new Date().toISOString(),
        },
      }
    }
  ),
}))

const { registerTaskWorkIpc } =
  await import('../apps/desktop/src/ipc/task-work.js')

const dataDir = tempDir('pacenote-task-work-ipc-')

/** The channels as the window would call them */
const channels = new Map<string, Run>()
const ipc = {
  handle: (channel: string, _denied: unknown, run: Run) =>
    channels.set(channel, run),
  handleDenying: (channel: string, _denied: unknown, run: Run) =>
    channels.set(channel, run),
  handleOrError: (channel: string, run: Run) => channels.set(channel, run),
  windowOnly: (channel: string, _denied: unknown, run: Run) =>
    channels.set(channel, run),
} as unknown as Ipc

let cli = 'claude'
registerTaskWorkIpc(
  ipc,
  {
    dataDir,
    settings: { effectiveEnv: () => ({ TASKS_CLI: cli }) },
    reader: { inThread: () => [] },
    cliBins: () => ({}),
  } as unknown as Desktop,
  {
    todo: { hasApp: () => false },
    sessions: { linkSoon: () => {}, sessionNow: () => ({}) },
    opencodeSessions: {},
    macs: () => undefined,
    historyMcp: '/dev/null',
  } as unknown as Parameters<typeof registerTaskWorkIpc>[2]
)

const [task] = addTasks(
  dataDir,
  [
    {
      title: 'Look into the failing deploy',
      asked_by: 'mina',
      where: '#ops',
      link: 'https://acme.slack.com/archives/C1/p1760000000000100',
      confidence: 'sure',
    },
  ],
  { settings: { on: true, dms: false, exclude: [] } }
).added

const continueIn = (tool: unknown) =>
  channels.get('pacenote:tasks:continue')!(task!.id, {
    tool,
    folder: '/work/shop',
  })

beforeEach(() => {
  opened.length = 0
  cli = 'claude'
})

describe('continuing a task from the window', () => {
  it('opens the tool picked, opencode included', async () => {
    // Continue in opencode once opened Claude Code
    for (const tool of ['opencode', 'codex', 'claude']) await continueIn(tool)
    expect(opened.map((o) => o.tool)).toEqual(['opencode', 'codex', 'claude'])
    expect(opened[0]!.folder).toBe('/work/shop')
  })

  it('opens the CLI set for tasks when the window names none it knows', async () => {
    cli = 'codex'
    await continueIn(undefined)
    await continueIn('vim')
    expect(opened.map((o) => o.tool)).toEqual(['codex', 'codex'])
  })

  it('asks for a folder first, and says when there is no such task', async () => {
    const run = channels.get('pacenote:tasks:continue')!
    expect(await run(task!.id, { tool: 'claude' })).toHaveProperty('error')
    expect(
      await run('slack:nope', { tool: 'claude', folder: '/w' })
    ).toHaveProperty('error')
    expect(opened).toEqual([])
  })
})

describe('a new session Pacenote runs for a task', () => {
  it('drafts its first message with the marker its work takes', async () => {
    const draft = channels.get('pacenote:tasks:new-session')!
    const made = (await draft(task!.id)) as {
      prompt: string
      marker: string
      folder?: string
    }
    expect(made.marker).toMatch(/^[0-9a-f-]{36}$/)
    expect(made.prompt).toContain(`[pacenote-task:${made.marker}]`)
    expect(made.prompt).toContain(`<task id="${task!.id}"`)
    expect(made.prompt).toContain(`close_task with id ${task!.id}`)
    // No repository: no folder to open it in yet
    expect(made.folder).toBeUndefined()
    // Each draft its own marker; none for a task that is not there
    expect(((await draft(task!.id)) as { marker: string }).marker).not.toBe(
      made.marker
    )
    expect(await draft('slack:nope')).toBeNull()
    expect(await draft(undefined)).toBeNull()
  })
})

describe('copying a reply to send', () => {
  const drafts = () =>
    workFor(readWork(dataDir).entries, task!.id).filter(
      (entry) => entry.kind === 'draft'
    )

  it('marks the draft copied once the clipboard has it, not when it refuses', async () => {
    const copy = channels.get('pacenote:tasks:copy-reply')!
    // Electron's clipboard writes are promises: one can fail
    clipboard.writeText.mockRejectedValueOnce(
      new Error('The clipboard is busy')
    )
    expect(await copy(task!.id, 'Looking at it today.')).toEqual({
      error: 'The clipboard is busy',
    })
    expect(drafts()).toEqual([])

    expect(await copy(task!.id, 'Looking at it today.')).toEqual({})
    expect(clipboard.writeText).toHaveBeenLastCalledWith('Looking at it today.')
    expect(drafts()).toMatchObject([
      { text: 'Looking at it today.', copiedAt: expect.any(String) },
    ])
  })
})
