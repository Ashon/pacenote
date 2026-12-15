import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { describe, expect, it } from 'vitest'
import { SessionIndex } from '../apps/desktop/src/session-index.js'
import { skillUses as usesRefresher } from '../apps/desktop/src/skill-uses.js'
import { handoffPrompt } from '../apps/desktop/src/handoff.js'
import { skillCalls } from '../src/skills/calls.js'
import { matchSkills, skillLine, withSkillLine } from '../src/skills/offer.js'
import { readTranscript, type Moment } from '../src/skills/steps.js'
import { codexSkills } from '../src/skills/used.js'
import {
  createSkill,
  editSkill,
  installSkill,
  readSkills,
  skillsView,
  type SkillsContext,
} from '../src/skills/store.js'
import type { SkillUses } from '../src/skills/types.js'
import {
  recordUses,
  sessionUses,
  skillSteps,
  skillsFor,
  skillUses,
  versionAt,
} from '../src/skills/uses.js'
import {
  changeUses,
  cleanFeedback,
  readUses,
  recordFeedback,
  recordOffer,
  sessionKey,
  sessionSkills,
  USES_FILE,
} from '../src/skills/uses-file.js'
import { registerTaskTools } from '../src/tasks/mcp.js'
import { taskContext } from '../src/tasks/context.js'
import { allTaskViews } from '../src/tasks/store.js'
import { addTasks, closeTask } from '../src/tasks/write.js'
import { changeWork, linkSession } from '../src/tasks/work.js'
import { connectClient } from './helpers/mcp.js'
import { seedSkillUse } from './e2e/support/skill-uses.js'
import { tempDir } from './helpers/temp.js'

const NOW = Date.now()
const HOUR = 60 * 60_000
const iso = (ms: number) => new Date(ms).toISOString()
const root = tempDir('pacenote-skill-uses-')
let count = 0

const BODY = [
  '# Release notes',
  '',
  '1. Read what changed with `git log --oneline`.',
  '2. Check the build with `pnpm check`.',
  '3. Write the notes in docs/releases.',
  '4. Commit them with `git commit`.',
  '5. Open a pull request with `gh pr create`.',
].join('\n')

/** A home with Claude Code and Codex, a skill in use, and a task it fits */
function setup() {
  const dir = path.join(root, `case-${++count}`)
  const home = path.join(dir, 'home')
  const dataDir = path.join(home, '.pacenote')
  mkdirSync(dataDir, { recursive: true })
  mkdirSync(path.join(home, '.claude'), { recursive: true })
  mkdirSync(path.join(home, '.codex'), { recursive: true })
  const context: SkillsContext = {
    dataDir,
    home,
    locale: 'en',
    now: () => new Date(NOW - 48 * HOUR),
  }
  createSkill(context, {
    name: 'release-notes',
    description: 'Write the release notes for a cut and open its pull request.',
    text: BODY,
    scope: { kind: 'all' },
  })
  installSkill(context, 'release-notes', 'claude', { kind: 'user' })
  const [task] = addTasks(
    dataDir,
    [
      {
        title: 'Write the release notes for v2.0',
        asked_by: 'mina',
        where: '#payments',
        link: 'https://acme.slack.com/archives/C0PAY/p1765000000000100',
        confidence: 'sure',
        repo: 'Ashon/payments',
      },
    ],
    {
      settings: { on: true, dms: false, exclude: [] },
      now: new Date(NOW - 10 * HOUR),
      finished: true,
    }
  ).added
  return {
    dir,
    home,
    dataDir,
    context: { ...context, now: () => new Date(NOW) },
    task: task!,
  }
}

const line = (value: object) => JSON.stringify(value)

/** A Claude Code log: loads the skill, runs some steps, is asked for more */
function claudeLog(home: string, session: string, cwd: string, start: number) {
  const project = path.join(home, '.claude', 'projects', '-work')
  mkdirSync(project, { recursive: true })
  const at = (minutes: number) => iso(start + minutes * 60_000)
  const tool = (name: string, input: object, minutes: number) =>
    line({
      type: 'assistant',
      sessionId: session,
      cwd,
      timestamp: at(minutes),
      message: {
        role: 'assistant',
        content: [{ type: 'tool_use', name, input }],
      },
    })
  const you = (text: string, minutes: number) =>
    line({
      type: 'user',
      sessionId: session,
      cwd,
      timestamp: at(minutes),
      message: { role: 'user', content: text },
    })
  const file = path.join(project, `${session}.jsonl`)
  writeFileSync(
    file,
    [
      you('Write the release notes for v2.0', 0),
      tool('Bash', { command: 'git status' }, 1),
      tool('Skill', { skill: 'release-notes' }, 2),
      tool('Bash', { command: 'git log --oneline v1.9..HEAD' }, 3),
      tool('Bash', { command: 'pnpm check' }, 4),
      you('Also add the Korean notes under docs/releases/ko', 6),
      tool('Bash', { command: 'git commit -m "docs: notes"' }, 8),
      you('<command-name>/effort</command-name>', 9),
    ].join('\n') + '\n'
  )
  return file
}

describe("a skill's steps", () => {
  it('reads numbered lines, else headings, with the commands each names', () => {
    expect(skillSteps(BODY).map((s) => s.labels)).toEqual([
      ['git log'],
      ['pnpm check'],
      [],
      ['git commit'],
      ['gh pr create'],
    ])
    expect(
      skillSteps('## Build\nRun `pnpm build`.\n## Ship\nTag it.').map((s) => [
        s.text,
        s.labels,
      ])
    ).toEqual([
      ['Build', []],
      ['Ship', []],
    ])
  })

  it("takes the version a use ran at from the skill's history", () => {
    const { context } = setup()
    editSkill(
      { ...context, now: () => new Date(NOW - HOUR) },
      'release-notes',
      `---\nname: release-notes\ndescription: Write the release notes.\n---\n\n${BODY}\n`
    )
    const skill = readSkills(context.dataDir).skills[0]!
    expect(skill.version).toBe(2)
    expect(versionAt(skill, iso(NOW - 2 * HOUR))).toBe(1)
    expect(versionAt(skill, iso(NOW))).toBe(2)
  })
})

describe('how a session used a skill', () => {
  const skill = {
    name: 'release-notes',
    version: 1,
    history: [{ version: 1, at: iso(NOW - 48 * HOUR), by: 'you' as const }],
  }
  const timeline: Moment[] = [
    { kind: 'you', text: 'Write the release notes', typed: [] },
    { kind: 'ran', steps: ['git status'], skills: [] },
    { kind: 'ran', steps: [], skills: ['release-notes'] },
    { kind: 'ran', steps: ['git log'], skills: [] },
    { kind: 'ran', steps: ['pnpm check'], skills: [] },
    { kind: 'you', text: 'Also add the Korean notes', typed: [] },
    {
      kind: 'you',
      text: '<command-name>/effort</command-name>',
      typed: ['effort'],
    },
  ]
  const records = [skill] as never
  const text = () =>
    `---\nname: release-notes\ndescription: x\n---\n\n${BODY}\n`

  it('counts what it did after loading it, what it skipped and what you added', () => {
    const [used] = sessionUses({
      text,
      skills: records,
      uses: [{ name: 'release-notes', at: iso(NOW) }],
      timeline,
      offered: [],
      matched: [],
    })
    expect(used).toEqual({
      name: 'release-notes',
      version: 1,
      invoked: true,
      offered: false,
      followed: 2,
      total: 4,
      skipped: [
        { step: 4, label: 'Commit them with git commit.' },
        { step: 5, label: 'Open a pull request with gh pr create.' },
      ],
      added: ['Also add the Korean notes'],
    })
  })

  it('counts a typed /name only when it is one of your skills, and keeps offered and fitting ones', () => {
    expect(
      sessionUses({
        text,
        skills: records,
        uses: [{ name: 'effort', typed: true }],
        timeline,
        offered: [],
        matched: [],
      })
    ).toEqual([])
    const [offered] = sessionUses({
      text,
      skills: records,
      uses: [],
      timeline,
      offered: [{ name: 'release-notes', version: 1 }],
      matched: [],
    })
    expect(offered).toMatchObject({ invoked: false, offered: true, added: [] })
    expect(offered).not.toHaveProperty('matched')
    const [fit] = sessionUses({
      text,
      skills: records,
      uses: [],
      offered: [],
      matched: ['release-notes'],
    })
    expect(fit).toMatchObject({
      invoked: false,
      offered: false,
      matched: true,
      total: 0,
    })
  })
})

describe('the skills that fit a task', () => {
  it('names in-use skills installed for the tool, meant for its place, about its work, two at most', () => {
    const { context, task } = setup()
    const view = skillsView(context, { found: false }).skills
    expect(
      matchSkills({ skills: view, task, tool: 'claude' }).map((s) => [
        s.name,
        s.tools,
        s.why,
      ])
    ).toEqual([['release-notes', ['claude'], 'Fits this task']])
    // Not installed for Codex
    expect(matchSkills({ skills: view, task, tool: 'codex' })).toEqual([])
    // Not this kind of work
    expect(
      matchSkills({ skills: view, task: { title: 'Fix the login redirect' } })
    ).toEqual([])
    // Only for another area's repositories
    const elsewhere = view.map((s) => ({
      ...s,
      scope: { kind: 'area' as const, area: 'a-other', repos: ['Ashon/other'] },
    }))
    expect(matchSkills({ skills: elsewhere, task })).toEqual([])
    // Words of the tasks it was made from count twice
    expect(
      matchSkills({
        skills: view.map((s) => ({ ...s, description: 'Ship docs.' })),
        task: { title: 'Prepare the changelog' },
        madeFrom: () => ['Prepare the changelog for v1'],
      })[0]?.why
    ).toBe('Made from tasks like this one')
    const many = [1, 2, 3].map((n) => ({
      ...view[0]!,
      name: `notes-${n}`,
      uses30: n,
    }))
    expect(matchSkills({ skills: many, task }).map((s) => s.name)).toEqual([
      'notes-3',
      'notes-2',
    ])
  })

  it('puts the line after the task in the first message, in a handoff too', () => {
    const line = skillLine([{ name: 'release-notes', version: 3 }])
    expect(line).toBe(
      'Pacenote skills that fit this task: release-notes (v3). Use them when they help.'
    )
    expect(skillLine([])).toBe('')
    expect(
      withSkillLine('<task id="x">\nDo it\n</task>\n\nGo ahead.', line)
    ).toBe(`<task id="x">\nDo it\n</task>\n${line}\n\nGo ahead.`)
    expect(withSkillLine('Just this', line)).toBe(`Just this\n\n${line}`)
    expect(withSkillLine('Just this', '')).toBe('Just this')
    const { dataDir, task } = setup()
    const all = allTaskViews(dataDir)
    const view = all.find((t) => t.id === task.id)!
    const prompt = handoffPrompt(view, taskContext(view, all, [], [], 'en'), {
      marker: 'm1',
      planFirst: true,
      tool: 'claude',
      skills: [{ name: 'release-notes', version: 1 }],
    })
    expect(prompt).toContain(
      '</task>\nPacenote skills that fit this task: release-notes (v1). Use them when they help.'
    )
  })
})

describe('what Pacenote keeps of skill uses', () => {
  it('reads the sessions over: a task session that loaded the skill, its offer, and whether the task closed in it', async () => {
    const { home, dataDir, context, task } = setup()
    const start = NOW - 3 * HOUR
    claudeLog(home, 's-used', path.join(home, 'work'), start)
    changeWork(dataDir, (file) =>
      linkSession(
        file,
        {
          task: task.id,
          tool: 'claude',
          session: 's-used',
          cwd: path.join(home, 'work'),
          startedAt: iso(start),
        },
        new Date(start)
      )
    )
    recordOffer(dataDir, sessionKey('claude', 's-used'), {
      at: iso(start),
      tool: 'claude',
      task: task.id,
      skills: [{ name: 'release-notes', version: 1 }],
    })
    closeTask(dataDir, task.id, 'resolved', new Date(start + 10 * 60_000), {
      by: 'claude-code',
    })
    const refresher = usesRefresher({
      dataDir,
      home,
      index: new SessionIndex({ home }),
      warn: (message) => {
        throw new Error(message)
      },
    })
    await refresher.refresh(true)
    const file = readUses(dataDir)
    expect(file.sessions[sessionKey('claude', 's-used')]).toMatchObject({
      task: task.id,
      closed: true,
    })
    expect(sessionSkills(file, 'claude', 's-used')).toEqual([
      {
        name: 'release-notes',
        version: 1,
        invoked: true,
        offered: true,
        followed: 3,
        total: 4,
        skipped: [{ step: 5, label: 'Open a pull request with gh pr create.' }],
        added: ['Also add the Korean notes under docs/releases/ko'],
      },
    ])
    expect(skillsView(context).skills[0]?.uses30).toBe(1)
    // The transcript keeps the order it read
    const read = await readTranscript(
      'claude',
      path.join(home, '.claude', 'projects', '-work', 's-used.jsonl')
    )
    expect(
      read?.timeline?.filter((m) => m.kind === 'ran').map((m) => m.skills)
    ).toContainEqual(['release-notes'])
  })

  it("keeps a task's session no skill was named to as fitting, and sums a skill's uses up", () => {
    const { dataDir, context, task } = setup()
    recordUses(context, [
      {
        tool: 'claude',
        session: 's-fit',
        startedAt: iso(NOW - 5 * HOUR),
        lastAt: iso(NOW - 4 * HOUR),
        task: task.id,
        uses: [],
      },
      {
        tool: 'codex',
        session: 's-offered',
        startedAt: iso(NOW - 3 * HOUR),
        lastAt: iso(NOW - 2 * HOUR),
        uses: [],
      },
      {
        tool: 'opencode',
        session: 's-open',
        startedAt: iso(NOW - 2 * HOUR),
        lastAt: iso(NOW - HOUR),
        uses: [{ name: 'release-notes', at: iso(NOW - HOUR) }],
      },
      {
        tool: 'claude',
        session: 's-nothing',
        startedAt: iso(NOW - 2 * HOUR),
        lastAt: iso(NOW - HOUR),
        uses: [{ name: 'effort', typed: true }],
      },
    ])
    // Offered before reading: kept by the work entry's marker
    recordOffer(dataDir, 'entry:e1', {
      at: iso(NOW - 3 * HOUR),
      tool: 'codex',
      skills: [{ name: 'release-notes', version: 1 }],
    })
    recordUses(context, [
      {
        tool: 'codex',
        session: 's-offered',
        startedAt: iso(NOW - 3 * HOUR),
        lastAt: iso(NOW - 2 * HOUR),
        entry: 'e1',
        uses: [],
      },
    ])
    const file = readUses(dataDir)
    expect(Object.keys(file.sessions).sort()).toEqual([
      'claude:s-fit',
      'codex:s-offered',
      'opencode:s-open',
    ])
    expect(file.sessions['claude:s-fit']?.skills[0]).toMatchObject({
      matched: true,
    })
    // Not loaded nor offered: not listed on its page
    expect(sessionSkills(file, 'claude', 's-fit')).toEqual([])
    recordFeedback(dataDir, 'opencode:s-open', [
      { skill: 'release-notes', helped: true, note: 'Saved time', keep: [] },
    ])
    const uses = skillUses(dataDir, 'release-notes', { now: NOW })
    expect(uses.summary).toBe(
      'Used once in 30 days, helped 1 of 1; offered once and not used; fit one more session without being used'
    )
    expect(
      uses.uses.map((u) => [u.session.id, u.invoked, u.offered, u.helped])
    ).toEqual([
      ['s-open', true, false, true],
      ['s-offered', false, true, undefined],
    ])
    expect(
      skillUses(dataDir, 'release-notes', { now: NOW, locale: 'ko' }).summary
    ).toBe(
      '30일 동안 1번 썼어요, 1번 중 1번 도움이 됐어요; 1번 제안했지만 쓰지 않았어요; 맞는 세션 1개에서 쓰지 않았어요'
    )
  })

  it('checks what you said, and keeps the file within its bounds', () => {
    const { dataDir } = setup()
    const known = new Set(['release-notes'])
    expect(
      cleanFeedback(
        [
          {
            skill: 'release-notes',
            helped: false,
            note: ' a\n b ',
            keep: ['Add the ko notes', 3, ''],
          },
          { skill: 'release-notes', helped: true, keep: [] },
          { skill: 'other', helped: true, keep: [] },
          { skill: 'release-notes' },
        ],
        known
      )
    ).toEqual([
      {
        skill: 'release-notes',
        helped: false,
        note: 'a b',
        keep: ['Add the ko notes'],
      },
    ])
    expect(cleanFeedback('nope', known)).toEqual([])
    changeUses(
      dataDir,
      (file) => {
        for (let k = 0; k < 1005; k++)
          file.sessions[`claude:s${k}`] = {
            tool: 'claude',
            session: `s${k}`,
            startedAt: iso(NOW - k * 1000),
            lastAt: iso(NOW - k * 1000),
            skills: [],
          }
        file.sessions['claude:old'] = {
          tool: 'claude',
          session: 'old',
          startedAt: iso(NOW - 200 * 24 * HOUR),
          lastAt: iso(NOW - 200 * 24 * HOUR),
          skills: [],
        }
      },
      NOW
    )
    const sessions = readUses(dataDir).sessions
    expect(Object.keys(sessions)).toHaveLength(1000)
    expect(sessions['claude:old']).toBeUndefined()
    expect(sessions['claude:s1004']).toBeUndefined()
    expect(
      JSON.parse(readFileSync(path.join(dataDir, USES_FILE), 'utf8')).version
    ).toBe(1)
  })

  it('answers the skills calls: uses read over first, feedback by session', async () => {
    const { dataDir, context } = setup()
    let refreshed = 0
    const calls = skillCalls(() => context, undefined, undefined, {
      refresh: async () => {
        refreshed += 1
      },
    })
    const uses = (await calls['pacenote:skills:uses']!(
      'release-notes'
    )) as SkillUses
    expect(refreshed).toBe(1)
    expect(uses).toEqual({ summary: 'Not used in 30 days', uses: [] })
    expect(
      await calls['pacenote:skills:feedback']!('claude:s1', [
        { skill: 'release-notes', helped: true, keep: [] },
      ])
    ).toEqual({})
    expect(readUses(dataDir).feedback['claude:s1']?.items).toHaveLength(1)
    expect(await calls['pacenote:skills:feedback']!('nope', [])).toEqual({
      error: 'That session is no longer there.',
    })
  })
})

describe('what the AI tools are told', () => {
  it('task_context names the skills that fit; my_skills says how they were used', async () => {
    const { dataDir, home, context, task } = setup()
    recordUses(context, [
      {
        tool: 'claude',
        session: 's1',
        startedAt: iso(NOW - 2 * HOUR),
        lastAt: iso(NOW - HOUR),
        uses: [{ name: 'release-notes', at: iso(NOW - HOUR) }],
      },
    ])
    recordFeedback(dataDir, 'claude:s1', [
      { skill: 'release-notes', helped: true, keep: [] },
    ])
    const server = new McpServer({ name: 'pacenote', version: '0' })
    registerTaskTools(server, {
      dataDir,
      home,
      settings: () => ({ on: true, dms: false, exclude: [] }),
      now: () => NOW,
    })
    const client = await connectClient(server)
    const call = async (name: string, args: Record<string, unknown>) =>
      JSON.parse(
        (
          (await client.callTool({ name, arguments: args })) as {
            content: { text: string }[]
          }
        ).content[0]!.text
      ) as Record<string, unknown>
    const context1 = await call('task_context', { task: task.id })
    expect(context1.skills).toEqual([
      {
        name: 'release-notes',
        description:
          'Write the release notes for a cut and open its pull request.',
        version: 1,
        why: 'Fits this task',
        installedFor: ['claude'],
      },
    ])
    const mine = await call('my_skills', {})
    expect((mine.skills as object[])[0]).toMatchObject({
      name: 'release-notes',
      usesIn30Days: 1,
      lastUsed: iso(NOW - HOUR),
      helped: '1 of 1 said it helped',
    })
    expect(skillsFor({ dataDir, home }, task, 'codex')).toEqual([])
  })
})

describe('the e2e seed', () => {
  it('gives a task its skill fits in Claude Code', () => {
    const dir = path.join(root, `case-${++count}`)
    const home = path.join(dir, 'home')
    const dataDir = path.join(home, '.pacenote')
    mkdirSync(dataDir, { recursive: true })
    const seeded = seedSkillUse({ home, dataDir, now: NOW })
    const task = allTaskViews(dataDir).find((t) => t.id === seeded.task)!
    expect(
      skillsFor({ dataDir, home }, task, 'claude').map((s) => s.name)
    ).toEqual([seeded.skill])
  })
})

describe('review follow-ups', () => {
  it('does not count a SKILL.md path Codex only prints', () => {
    expect(codexSkills('cat ~/.agents/skills/release-notes/SKILL.md')).toEqual([
      'release-notes',
    ])
    expect(
      codexSkills('echo "cat ~/.agents/skills/release-notes/SKILL.md"')
    ).toEqual([])
    expect(
      codexSkills("printf '%s' 'sed -n 1p skills/release-notes/SKILL.md'")
    ).toEqual([])
    expect(codexSkills('echo hi; cat skills/release-notes/SKILL.md')).toEqual([
      'release-notes',
    ])
  })

  it('gives no step numbers to a skill offered and never loaded', () => {
    const [offered] = sessionUses({
      text: () => `---\nname: release-notes\ndescription: x\n---\n\n${BODY}\n`,
      skills: [
        {
          name: 'release-notes',
          version: 1,
          history: [{ version: 1, at: iso(NOW - 48 * HOUR), by: 'you' }],
        },
      ] as never,
      uses: [],
      timeline: [{ kind: 'ran', steps: ['pnpm check'], skills: [] }],
      offered: [{ name: 'release-notes', version: 1 }],
      matched: [],
    })
    expect(offered).toMatchObject({ followed: 0, total: 0, skipped: [] })
  })

  it('counts a fitting session only when the skill was installed for its tool by then', () => {
    const { dataDir, context, task } = setup()
    recordUses(context, [
      {
        tool: 'claude',
        session: 'before',
        startedAt: iso(NOW - 72 * HOUR),
        lastAt: iso(NOW - 71 * HOUR),
        task: task.id,
        uses: [],
      },
      {
        tool: 'codex',
        session: 'codex',
        startedAt: iso(NOW - 5 * HOUR),
        lastAt: iso(NOW - 4 * HOUR),
        task: task.id,
        uses: [],
      },
      {
        tool: 'claude',
        session: 'after',
        startedAt: iso(NOW - 5 * HOUR),
        lastAt: iso(NOW - 4 * HOUR),
        task: task.id,
        uses: [],
      },
    ])
    expect(Object.keys(readUses(dataDir).sessions)).toEqual(['claude:after'])
  })

  it('counts what you said by when you said it, and takes it back when you say nothing', () => {
    const { dataDir, context } = setup()
    recordUses(context, [
      {
        tool: 'claude',
        session: 'old',
        startedAt: iso(NOW - 40 * 24 * HOUR),
        lastAt: iso(NOW - 40 * 24 * HOUR),
        uses: [{ name: 'release-notes', at: iso(NOW - 40 * 24 * HOUR) }],
      },
    ])
    recordFeedback(dataDir, 'claude:old', [
      { skill: 'release-notes', helped: false, keep: [] },
    ])
    expect(skillUses(dataDir, 'release-notes', { now: NOW }).summary).toBe(
      'Not used in 30 days, helped 0 of 1'
    )
    recordFeedback(dataDir, 'claude:old', [])
    expect(readUses(dataDir).feedback).toEqual({})
    expect(skillUses(dataDir, 'release-notes', { now: NOW }).summary).toBe(
      'Not used in 30 days'
    )
  })
})

describe('the fit a session keeps', () => {
  it('marks a skill loaded where it fit', () => {
    const [skill] = sessionUses({
      text: () => undefined,
      skills: [{ name: 'release-notes', history: [], version: 1 }] as never,
      uses: [{ name: 'release-notes', at: iso(NOW) }],
      offered: [],
      matched: ['release-notes'],
    })
    expect(skill).toMatchObject({ invoked: true, fit: true })
    expect(skill).not.toHaveProperty('matched')
  })

  it('marks a skill you typed yourself, not when the agent also loaded it', () => {
    const run = (uses: { name: string; at: string; typed?: boolean }[]) =>
      sessionUses({
        text: () => undefined,
        skills: [{ name: 'release-notes', history: [], version: 1 }] as never,
        uses,
        offered: [],
        matched: [],
      })[0]
    expect(
      run([{ name: 'release-notes', at: iso(NOW), typed: true }])
    ).toMatchObject({ typed: true })
    expect(
      run([
        { name: 'release-notes', at: iso(NOW), typed: true },
        { name: 'release-notes', at: iso(NOW) },
      ])
    ).not.toHaveProperty('typed')
  })
})
