import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { addTasks, closeTask } from '../../../src/tasks/write.js'
import { changeWork, linkSession } from '../../../src/tasks/work.js'
import type { ClaudeRule } from './world.js'

/**
 * Repeated work for a recap to suggest a skill of (src/skills/repeats.ts):
 * four tasks of one kind in a repository, done this week (so one can be
 * marked as other work and the card stays), each with a
 * Claude Code session that ran the same steps (pnpm check, git commit,
 * gh pr create), linked to it in tasks-work.json.
 */
export function seedRepeatedWork(options: {
  /** HOME: the sessions' logs go in its .claude/projects */
  root: string
  /** Pacenote's data folder */
  dataDir: string
  /** The folder the sessions ran in */
  cwd: string
  repo?: string
  now: number
}): { tasks: string[]; sessions: string[] } {
  const { root, dataDir, cwd, now } = options
  const repo = options.repo ?? 'Ashon/payments'
  const HOUR = 60 * 60_000
  const titles = [
    'Write the release notes for v1.2',
    'Write the release notes for v1.3',
    'Write release notes for v1.4',
    'Write the release notes for v1.5',
  ]
  const added = addTasks(
    dataDir,
    titles.map((title, k) => ({
      title,
      asked_by: 'mina',
      where: '#payments',
      link: `https://acme.slack.com/archives/C0PAYMENTS/p${Math.floor((now - (k + 5) * HOUR) / 1000)}000100`,
      confidence: 'sure',
      repo,
    })),
    {
      settings: { on: true, dms: false, exclude: [] },
      now: new Date(now - 6 * HOUR),
      finished: true,
    }
  ).added
  const sessions: string[] = []
  added.forEach((task, k) => {
    if (!task) return
    const session = `s-repeat-${k + 1}`
    const at = (minutes: number) =>
      new Date(
        now - (titles.length - k) * HOUR + minutes * 60_000
      ).toISOString()
    writeRepeatSession({ root, cwd, session, title: task.title, at })
    changeWork(dataDir, (file) =>
      linkSession(
        file,
        { task: task.id, tool: 'claude', session, cwd, startedAt: at(0) },
        new Date(at(0))
      )
    )
    closeTask(dataDir, task.id, 'resolved', new Date(at(12)), {
      by: 'claude-code',
      note: 'Release notes merged',
    })
    sessions.push(session)
  })
  return { tasks: added.flatMap((t) => (t ? [t.id] : [])), sessions }
}

/**
 * A Claude Code session that ran the same steps (git log, pnpm check, git
 * commit, gh pr create) in cwd, its log in HOME's .claude/projects
 */
function writeRepeatSession(options: {
  root: string
  cwd: string
  session: string
  /** What you asked it first */
  title: string
  /** When, minutes after it started */
  at: (minutes: number) => string
}) {
  const { root, cwd, session, title, at } = options
  const project = path.join(root, '.claude', 'projects', '-repeated-work')
  mkdirSync(project, { recursive: true })
  const line = (value: object) => JSON.stringify(value)
  const bash = (command: string, minutes: number) =>
    line({
      type: 'assistant',
      sessionId: session,
      cwd,
      timestamp: at(minutes),
      message: {
        role: 'assistant',
        content: [{ type: 'tool_use', name: 'Bash', input: { command } }],
      },
    })
  writeFileSync(
    path.join(project, `${session}.jsonl`),
    [
      line({
        type: 'user',
        sessionId: session,
        cwd,
        timestamp: at(0),
        message: { role: 'user', content: title },
      }),
      bash('git log --oneline v1.1..HEAD', 1),
      bash('pnpm check', 5),
      bash('git commit -m "docs: release notes"', 9),
      bash('gh pr create --fill', 10),
    ].join('\n') + '\n'
  )
}

/**
 * One more release-notes session, linked to no task: the week's look counts
 * it with the tasks, standing for one (src/skills/week.ts)
 */
export function seedAloneRepeat(options: {
  root: string
  cwd: string
  now: number
}): string {
  const session = 's-repeat-alone'
  writeRepeatSession({
    ...options,
    session,
    title: 'Write the release notes for v1.6',
    at: (minutes) =>
      new Date(options.now - 30 * 60_000 + minutes * 60_000).toISOString(),
  })
  return session
}

/** The fake CLI's answer when asked to draft a skill from repeated work */
export const DRAFT_RULE: ClaudeRule = {
  match: 'Write an Agent Skill',
  answer: JSON.stringify({
    name: 'release-notes',
    description:
      'Write the release notes for a new version. Use when a release is cut.',
    lines: [
      {
        text: 'Write the release notes from the commits since the last tag.',
        from: [],
      },
      { text: '', from: [] },
      {
        text: '1. List the commits since the last tag.',
        from: ['S1', 'S2', 'S3', 'S4'],
      },
      { text: '2. Run pnpm check.', from: ['S1', 'S2', 'S3', 'S4'] },
      {
        text: '3. Commit and open a pull request; ask mina in #payments to review.',
        from: ['S2'],
      },
    ],
  }),
}
