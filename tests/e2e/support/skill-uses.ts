import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { createSkill, installSkill } from '../../../src/skills/store.js'
import { addTasks } from '../../../src/tasks/write.js'

/**
 * A skill in use that fits a task (src/skills/offer.ts), for a session
 * started from the task to be offered it: release-notes, installed for
 * Claude Code at home (~/.claude/skills), its four steps naming git log,
 * pnpm check, git commit and gh pr create; and an open task in the
 * repository whose title shares its words.
 *
 * The fake claude, sent a first message naming the skill (the line
 * skillLine writes), loads it with the Skill tool and runs git log and
 * pnpm check: its session then used it (invoked), followed 2 of 4 steps, and
 * skipped 3 and 4. Anything you send after that is what you added.
 */
export function seedSkillUse(options: {
  /** HOME of the desktop app: where ~/.claude is */
  home: string
  /** Pacenote's data folder */
  dataDir: string
  repo?: string
  now: number
}): { skill: string; task: string } {
  const { home, dataDir, now } = options
  mkdirSync(path.join(home, '.claude'), { recursive: true })
  const context = { dataDir, home, locale: 'en' as const }
  createSkill(context, {
    name: 'release-notes',
    description: 'Write the release notes for a cut and open its pull request.',
    text: [
      '# Release notes',
      '',
      '1. Read what changed with `git log --oneline`.',
      '2. Check the build with `pnpm check`.',
      '3. Commit the notes with `git commit`.',
      '4. Open a pull request with `gh pr create`.',
    ].join('\n'),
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
        link: `https://acme.slack.com/archives/C0PAYMENTS/p${Math.floor(now / 1000)}000200`,
        confidence: 'sure',
        repo: options.repo ?? 'Ashon/payments',
      },
    ],
    {
      settings: { on: true, dms: false, exclude: [] },
      now: new Date(now - 60 * 60_000),
      finished: true,
    }
  ).added
  if (!task) throw new Error('The task was not added')
  return { skill: 'release-notes', task: task.id }
}
