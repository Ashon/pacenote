import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  changeSkills,
  createSkill,
  installSkill,
  readSkills,
} from '../../../src/skills/store.js'
import { changeUses } from '../../../src/skills/uses-file.js'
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

const HOUR = 60 * 60_000

/** A session's record of release-notes, as phase 3 keeps it */
function kept(version: number, steps: { followed: number; skip4?: boolean }) {
  return {
    name: 'release-notes',
    version,
    invoked: true,
    offered: false,
    followed: steps.followed,
    total: 4,
    skipped: steps.skip4 ? [{ step: 4, label: 'gh pr create' }] : [],
    added: [],
  }
}

/**
 * seedSkillUse's skill with three sessions in the last ten days that loaded
 * it on v1 and each skipped step 4 (gh pr create): the week's recap shows a
 * look at it, kind 'skipped', offer 'tune'. Session ids: look-1..look-3.
 */
export function seedSkillLook(options: {
  home: string
  dataDir: string
  repo?: string
  now: number
  /** Its SKILL.md with CRLF line ends, as one written on Windows */
  crlf?: boolean
}): { skill: string; task: string; sessions: string[] } {
  const seeded = seedSkillUse(options)
  if (options.crlf) {
    const file = path.join(options.dataDir, 'skills', seeded.skill, 'SKILL.md')
    writeFileSync(file, readFileSync(file, 'utf8').replace(/\n/g, '\r\n'))
  }
  const sessions = ['look-1', 'look-2', 'look-3']
  changeUses(options.dataDir, (file) => {
    sessions.forEach((id, i) => {
      const at = new Date(options.now - (10 - i * 2) * 24 * HOUR).toISOString()
      file.sessions[`claude:${id}`] = {
        tool: 'claude',
        session: id,
        startedAt: at,
        lastAt: at,
        skills: [kept(1, { followed: 3, skip4: true })],
      }
    })
  })
  return { ...seeded, sessions }
}

/**
 * After v2 of the skill is saved (Save as v2 in the tune sheet): dates that
 * change three days back and records three sessions on v2 since, each
 * following all four steps, with Helped at Wrap up; the week's recap then
 * shows how v2 did against v1 (SkillAfter, enough, better).
 */
export function seedAfter(options: {
  dataDir: string
  skill: string
  now: number
}): void {
  const changed = new Date(options.now - 3 * 24 * HOUR).toISOString()
  changeSkills(options.dataDir, (file) => {
    const skill = file.skills.find((s) => s.name === options.skill)
    const last = skill?.history.at(-1)
    if (!skill || !last || skill.version < 2)
      throw new Error(`${options.skill} has no v2 yet`)
    last.at = changed
    skill.updatedAt = changed
  })
  const version = readSkills(options.dataDir).skills.find(
    (s) => s.name === options.skill
  )!.version
  changeUses(options.dataDir, (file) => {
    ;['after-1', 'after-2', 'after-3'].forEach((id, i) => {
      const at = new Date(options.now - (2 - i * 0.5) * 24 * HOUR).toISOString()
      const key = `claude:${id}`
      file.sessions[key] = {
        tool: 'claude',
        session: id,
        startedAt: at,
        lastAt: at,
        skills: [{ ...kept(version, { followed: 4 }), name: options.skill }],
      }
      file.feedback[key] = {
        at,
        items: [{ skill: options.skill, helped: true, keep: [] }],
      }
    })
  })
}
