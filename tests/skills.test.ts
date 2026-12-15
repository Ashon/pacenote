import { execFileSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { describe, expect, it } from 'vitest'
import { parseSkill, skillDir, skillText } from '../src/skills/files.js'
import { excludeFile, letIntoGit } from '../src/skills/links.js'
import { skillCalls } from '../src/skills/calls.js'
import { skillErrorWords } from '../src/skills/check.js'
import {
  createSkill,
  editSkill,
  importSkill,
  installSkill,
  readSkills,
  repairSkill,
  revertSkill,
  setSkillState,
  skillDetail,
  skillsView,
  uninstallSkill,
  type SkillsContext,
} from '../src/skills/store.js'
import type { SkillPlaceView, SkillTool } from '../src/skills/types.js'
import {
  claudeSkill,
  codexSkills,
  countedUses,
  opencodeSkill,
  typedSkills,
} from '../src/skills/used.js'
import { registerTaskTools } from '../src/tasks/mcp.js'
import { saveRepo } from '../src/tasks/folders.js'
import type { TasksSettings } from '../src/tasks/settings.js'
import { exportedSkills } from '../apps/desktop/src/opencode-sessions.js'
import { connectClient } from './helpers/mcp.js'
import { tempDir } from './helpers/temp.js'

const AT = new Date('2026-12-15T03:00:00.000Z')
const on: TasksSettings = { on: true, dms: false, exclude: [] }
const root = tempDir('pacenote-skills-')
let count = 0

/** A home with the tools on it, and a data folder */
function setup(tools: SkillTool[] = ['claude', 'codex', 'opencode']) {
  const dir = path.join(root, `case-${++count}`)
  const home = path.join(dir, 'home')
  const dataDir = path.join(home, '.pacenote')
  mkdirSync(dataDir, { recursive: true })
  const homes: Record<SkillTool, string> = {
    claude: '.claude',
    codex: '.codex',
    opencode: '.config/opencode',
  }
  for (const tool of tools)
    mkdirSync(path.join(home, homes[tool]), { recursive: true })
  const context: SkillsContext = {
    dataDir,
    home,
    locale: 'en',
    now: () => AT,
  }
  return { dir, home, dataDir, context }
}

/** A repository folder, known to Pacenote as owner/name */
function repo(dir: string, dataDir: string, name: string) {
  const folder = path.join(dir, 'work', name.split('/')[1] as string)
  mkdirSync(folder, { recursive: true })
  execFileSync('git', ['init', '-q'], { cwd: folder })
  saveRepo(dataDir, name, folder)
  return folder
}

const draft = (name = 'release-notes') => ({
  name,
  description: 'Write release notes: run before a release.',
  text: 'Read the commits since the last tag, then write the notes.\n',
  scope: { kind: 'all' as const },
})

const healthOf = (places: SkillPlaceView[], tool: SkillTool) =>
  places.find((p) => p.tool === tool)?.health

describe('SKILL.md', () => {
  it('reads the name and description, quoted or folded, and writes them back', () => {
    const text = skillText('a-b', 'Does: things, "well"', 'Body\n')
    expect(parseSkill(text)).toEqual({
      name: 'a-b',
      description: 'Does: things, "well"',
      body: '\nBody\n',
    })
    expect(
      parseSkill('---\nname: x\ndescription: >\n  one\n  two\n---\nhi')
        .description
    ).toBe('one two')
    expect(parseSkill('no frontmatter')).toEqual({ body: 'no frontmatter' })
  })
})

describe('skills', () => {
  it('creates a draft, links it for each tool, and opencode goes through Claude Code', () => {
    const { home, dataDir, context } = setup()
    createSkill(context, draft())
    let view = skillsView(context)
    expect(view.skills[0]).toMatchObject({ state: 'draft', version: 1 })
    expect(healthOf(view.skills[0]!.places, 'claude')).toBe('off')
    expect(
      readFileSync(
        path.join(skillDir(dataDir, 'release-notes'), 'SKILL.md'),
        'utf8'
      )
    ).toContain('name: release-notes')

    installSkill(context, 'release-notes', 'claude', { kind: 'user' })
    installSkill(context, 'release-notes', 'codex', { kind: 'user' })
    installSkill(context, 'release-notes', 'opencode', { kind: 'user' })
    const claudeLink = path.join(home, '.claude/skills/release-notes')
    expect(lstatSync(claudeLink).isSymbolicLink()).toBe(true)
    expect(readlinkSync(claudeLink)).toBe(skillDir(dataDir, 'release-notes'))
    expect(
      lstatSync(
        path.join(home, '.agents/skills/release-notes')
      ).isSymbolicLink()
    ).toBe(true)
    // opencode reads ~/.claude/skills: no link of its own
    expect(
      existsSync(path.join(home, '.config/opencode/skills/release-notes'))
    ).toBe(false)

    view = skillsView(context)
    const skill = view.skills[0]!
    expect(skill.state).toBe('in-use')
    expect(healthOf(skill.places, 'claude')).toBe('linked')
    expect(healthOf(skill.places, 'codex')).toBe('linked')
    expect(healthOf(skill.places, 'opencode')).toBe('via-claude')

    // Without Claude Code's link, opencode needs its own
    uninstallSkill(context, 'release-notes', 'claude', { kind: 'user' })
    expect(existsSync(claudeLink)).toBe(false)
    expect(healthOf(skillsView(context).skills[0]!.places, 'opencode')).toBe(
      'missing'
    )
    repairSkill(context, 'release-notes')
    expect(
      lstatSync(
        path.join(home, '.config/opencode/skills/release-notes')
      ).isSymbolicLink()
    ).toBe(true)
    expect(healthOf(skillsView(context).skills[0]!.places, 'opencode')).toBe(
      'linked'
    )
  })

  it("never takes a skill of yours, and leaves a tool that isn't on this Mac alone", () => {
    const { home, context } = setup(['claude'])
    const yours = path.join(home, '.claude/skills/release-notes')
    mkdirSync(yours, { recursive: true })
    writeFileSync(
      path.join(yours, 'SKILL.md'),
      '---\nname: release-notes\ndescription: mine\n---\n'
    )
    createSkill(context, draft())
    expect(() =>
      installSkill(context, 'release-notes', 'claude', { kind: 'user' })
    ).toThrow('A skill of yours named "release-notes" is already there')
    expect(lstatSync(yours).isDirectory()).toBe(true)
    expect(() =>
      installSkill(context, 'release-notes', 'codex', { kind: 'user' })
    ).toThrow('That tool is not on this Mac.')
    const places = skillsView(context).skills[0]!.places
    expect(healthOf(places, 'claude')).toBe('taken')
    expect(healthOf(places, 'codex')).toBe('no-tool')
    // Taking it out leaves yours where it is
    uninstallSkill(context, 'release-notes', 'claude', { kind: 'user' })
    expect(existsSync(path.join(yours, 'SKILL.md'))).toBe(true)
  })

  it("links an area's skill in its repositories, kept out of git, and says which have no folder", () => {
    const { dir, dataDir, context } = setup()
    const folder = repo(dir, dataDir, 'ashon/payments')
    createSkill(context, {
      ...draft('deploy-check'),
      scope: {
        kind: 'area',
        area: 'a1',
        repos: ['ashon/payments', 'ashon/gone'],
      },
    })
    installSkill(context, 'deploy-check', 'claude', {
      kind: 'repo',
      repo: 'ashon/payments',
    })
    installSkill(context, 'deploy-check', 'codex', {
      kind: 'repo',
      repo: 'ashon/payments',
    })
    expect(
      lstatSync(
        path.join(folder, '.claude/skills/deploy-check')
      ).isSymbolicLink()
    ).toBe(true)
    const exclude = readFileSync(excludeFile(folder)!, 'utf8')
    expect(exclude).toContain('/.claude/skills/deploy-check')
    expect(exclude).toContain('/.agents/skills/deploy-check')
    expect(
      execFileSync('git', ['status', '--porcelain'], { cwd: folder }).toString()
    ).toBe('')
    expect(() =>
      installSkill(context, 'deploy-check', 'claude', {
        kind: 'repo',
        repo: 'ashon/gone',
      })
    ).toThrow('ashon/gone has no folder on this Mac.')
    const places = skillsView(context).skills[0]!.places
    expect(
      places
        .filter((p) => p.place.kind === 'repo' && p.place.repo === 'ashon/gone')
        .map((p) => p.health)
    ).toEqual(['no-folder', 'no-folder', 'no-folder'])

    uninstallSkill(context, 'deploy-check', 'claude', {
      kind: 'repo',
      repo: 'ashon/payments',
    })
    uninstallSkill(context, 'deploy-check', 'codex', {
      kind: 'repo',
      repo: 'ashon/payments',
    })
    expect(readFileSync(excludeFile(folder)!, 'utf8')).not.toContain(
      'deploy-check'
    )
    expect(readFileSync(excludeFile(folder)!, 'utf8')).not.toContain(
      'Pacenote skills'
    )
  })

  it('rests, deletes and brings back a skill, linking it again where it was', () => {
    const { home, context } = setup()
    createSkill(context, draft())
    installSkill(context, 'release-notes', 'claude', { kind: 'user' })
    const link = path.join(home, '.claude/skills/release-notes')
    setSkillState(context, 'release-notes', 'resting')
    expect(existsSync(link)).toBe(false)
    expect(healthOf(skillsView(context).skills[0]!.places, 'claude')).toBe(
      'off'
    )
    setSkillState(context, 'release-notes', 'deleted', 'not needed')
    expect(readSkills(context.dataDir).skills[0]).toMatchObject({
      state: 'deleted',
      deletedAt: AT.toISOString(),
      deletedWhy: 'not needed',
    })
    expect(() => createSkill(context, draft())).toThrow(
      'A deleted skill is named'
    )
    expect(() =>
      installSkill(context, 'release-notes', 'claude', { kind: 'user' })
    ).toThrow('is deleted')
    setSkillState(context, 'release-notes', 'in-use')
    expect(lstatSync(link).isSymbolicLink()).toBe(true)
    expect(readSkills(context.dataDir).skills[0]!.deletedAt).toBeUndefined()
  })

  it('finds a broken link and links it again', () => {
    const { home, dataDir, context } = setup()
    createSkill(context, draft())
    installSkill(context, 'release-notes', 'claude', { kind: 'user' })
    const link = path.join(home, '.claude/skills/release-notes')
    // The data folder moved: the link leads to an old place inside it
    execFileSync('rm', [link])
    symlinkSync(path.join(dataDir, 'skills', 'old-name'), link)
    expect(healthOf(skillsView(context).skills[0]!.places, 'claude')).toBe(
      'broken'
    )
    repairSkill(context, 'release-notes')
    expect(readlinkSync(link)).toBe(skillDir(dataDir, 'release-notes'))
  })

  it('keeps each version of SKILL.md and goes back to one', () => {
    const { context } = setup()
    createSkill(context, draft())
    const first = skillDetail(context, 'release-notes').text
    const second = skillText(
      'release-notes',
      'Notes, the short way.',
      'Only the headline.\n'
    )
    editSkill(context, 'release-notes', second)
    expect(skillDetail(context, 'release-notes')).toMatchObject({
      text: second,
      skill: { version: 2, description: 'Notes, the short way.' },
    })
    expect(() =>
      editSkill(context, 'release-notes', skillText('other', 'x', 'y'))
    ).toThrow('SKILL.md has to keep the name "release-notes"')
    revertSkill(context, 'release-notes', 1)
    const back = skillDetail(context, 'release-notes')
    expect(back.text).toBe(first)
    expect(back.skill.version).toBe(3)
    expect(back.skill.history.at(-1)).toMatchObject({
      version: 3,
      why: 'back to 1',
    })
    expect(() => revertSkill(context, 'release-notes', 9)).toThrow(
      "Version 9 isn't kept"
    )
  })

  it('refuses a name the tools would not load, or one already kept', () => {
    const { context } = setup()
    expect(() => createSkill(context, draft('Release Notes'))).toThrow(
      "can't be a skill's name"
    )
    expect(() =>
      createSkill(context, { ...draft(), description: ' ' })
    ).toThrow('Say in a line')
    createSkill(context, draft())
    expect(() => createSkill(context, draft())).toThrow(
      'You already have a skill named'
    )
    expect(() => createSkill({ ...context, locale: 'ko' }, draft())).toThrow(
      '"release-notes" 스킬이 이미 있어요.'
    )
  })

  it('finds your own skills and copies one in, leaving yours as it is', () => {
    const { dir, home, dataDir, context } = setup()
    const yours = path.join(home, '.claude/skills/review-pr')
    mkdirSync(path.join(yours, 'scripts'), { recursive: true })
    writeFileSync(
      path.join(yours, 'SKILL.md'),
      '---\nname: review-pr\ndescription: Review a pull request.\n---\nSteps.\n'
    )
    writeFileSync(path.join(yours, 'scripts', 'check.sh'), 'echo ok\n')
    // Claude Code's synced skills and Codex's system ones are not yours to copy
    mkdirSync(path.join(home, '.claude/skills/synced/x'), { recursive: true })
    mkdirSync(path.join(home, '.codex/skills/.system/y'), { recursive: true })
    const folder = repo(dir, dataDir, 'ashon/web')
    mkdirSync(path.join(folder, '.agents/skills/lint-fix'), { recursive: true })
    writeFileSync(
      path.join(folder, '.agents/skills/lint-fix/SKILL.md'),
      '---\nname: lint-fix\ndescription: Fix lint.\n---\n'
    )
    let view = skillsView(context)
    expect(view.found.map((f) => [f.name, f.tool, f.repo, f.kept])).toEqual([
      ['lint-fix', 'codex', 'ashon/web', false],
      ['review-pr', 'claude', undefined, false],
    ])
    importSkill(context, yours)
    view = skillsView(context)
    expect(view.skills[0]).toMatchObject({
      name: 'review-pr',
      description: 'Review a pull request.',
      state: 'draft',
      origin: { kind: 'imported', from: yours },
    })
    expect(
      readFileSync(
        path.join(skillDir(dataDir, 'review-pr'), 'scripts', 'check.sh'),
        'utf8'
      )
    ).toBe('echo ok\n')
    expect(lstatSync(yours).isDirectory()).toBe(true)
    expect(view.found.find((f) => f.name === 'review-pr')?.kept).toBe(true)
    expect(() => importSkill(context, yours)).toThrow(
      'You already have a skill named'
    )
    expect(() => importSkill(context, path.join(dir, 'nowhere'))).toThrow(
      'That skill is no longer there.'
    )
    // Pacenote's own links are not yours
    installSkill(context, 'review-pr', 'codex', { kind: 'user' })
    expect(
      skillsView(context).found.filter((f) => f.tool === 'codex' && !f.repo)
    ).toEqual([])
  })
})

describe('skills used in sessions', () => {
  it("reads each tool's way of using a skill", () => {
    expect(
      claudeSkill({ type: 'tool_use', name: 'Skill', input: { skill: 'rex' } })
    ).toBe('rex')
    expect(
      claudeSkill({ type: 'tool_use', name: 'Bash', input: { skill: 'rex' } })
    ).toBeUndefined()
    expect(
      typedSkills(
        '<command-name>/release-notes</command-name> <command-args>x</command-args>'
      )
    ).toEqual(['release-notes'])
    expect(
      codexSkills(
        '{"cmd":"cat /Users/me/.agents/skills/rex/SKILL.md && cat ./.agents/skills/rex/SKILL.md"}'
      )
    ).toEqual(['rex'])
    expect(codexSkills('cat README.md')).toEqual([])
    expect(
      opencodeSkill({
        type: 'tool',
        name: 'skill',
        state: { input: { id: 'deploy-check' } },
      })
    ).toBe('deploy-check')
    expect(
      exportedSkills({
        messages: [
          { type: 'user', text: 'go' },
          {
            type: 'assistant',
            time: { created: AT.getTime() },
            content: [
              { type: 'tool', name: 'skill', state: { input: { id: 'rex' } } },
              {
                type: 'tool',
                name: 'read',
                state: { input: { filePath: 'x' } },
              },
            ],
          },
        ],
      })
    ).toEqual([{ name: 'rex', at: AT.toISOString() }])
  })
})

describe('my_skills', () => {
  it('lists the skills, where each applies and which tools have it', async () => {
    const { dir, home, dataDir, context } = setup()
    repo(dir, dataDir, 'ashon/payments')
    createSkill(context, draft())
    installSkill(context, 'release-notes', 'claude', { kind: 'user' })
    createSkill(context, {
      ...draft('deploy-check'),
      scope: { kind: 'area', area: 'a1', repos: ['ashon/payments'] },
    })
    createSkill(context, draft('old-one'))
    setSkillState(context, 'old-one', 'deleted')
    const server = new McpServer({ name: 'pacenote', version: 'test' })
    registerTaskTools(server, {
      dataDir,
      home,
      repo: 'ashon/web',
      settings: () => on,
      now: () => AT.getTime(),
    })
    const client = await connectClient(server)
    const call = async (args: Record<string, unknown> = {}) => {
      const result = await client.callTool({
        name: 'my_skills',
        arguments: args,
      })
      const [content] = result.content as { type: string; text: string }[]
      return JSON.parse(content!.text) as {
        skills: Record<string, unknown>[]
        note?: string
      }
    }
    const listed = await call()
    expect(listed.skills.map((s) => s.name)).toEqual([
      'release-notes',
      'deploy-check',
    ])
    expect(listed.skills[0]).toMatchObject({
      appliesTo: 'all their work',
      appliesHere: true,
      state: 'in use',
      linked: ['claude', 'opencode (through Claude Code)'],
    })
    expect(listed.skills[1]).toMatchObject({
      appliesTo: 'an area: ashon/payments',
      appliesHere: false,
      state: 'drafted',
      linked: [],
    })
    expect(
      (await call({ state: 'deleted' })).skills.map((s) => s.name)
    ).toEqual(['old-one'])
    expect(await call({ state: 'resting' })).toEqual({
      skills: [],
      note: 'No skills resting.',
    })
  })
})

describe('list_skills_for_tool', () => {
  it('lists only the skills in use with a working link for that tool', async () => {
    const { home, dataDir, context } = setup()
    createSkill(context, draft())
    installSkill(context, 'release-notes', 'claude', { kind: 'user' })
    // Linked for Codex, then its link gone: broken, left out
    createSkill(context, draft('deploy-check'))
    const broken = installSkill(context, 'deploy-check', 'codex', {
      kind: 'user',
    }).installs[0]!.path
    rmSync(broken!, { recursive: true, force: true })
    // Linked for Codex, then resting: left out
    createSkill(context, draft('old-one'))
    installSkill(context, 'old-one', 'codex', { kind: 'user' })
    setSkillState(context, 'old-one', 'resting')
    // A draft: linked nowhere
    createSkill(context, draft('drafted'))
    const server = new McpServer({ name: 'pacenote', version: 'test' })
    registerTaskTools(server, {
      dataDir,
      home,
      repo: 'ashon/web',
      settings: () => on,
      now: () => AT.getTime(),
    })
    const client = await connectClient(server)
    const call = async (tool: string) => {
      const result = await client.callTool({
        name: 'list_skills_for_tool',
        arguments: { tool },
      })
      const [content] = result.content as { type: string; text: string }[]
      return JSON.parse(content!.text) as Record<string, unknown>
    }
    expect(await call('claude')).toMatchObject({
      tool: 'claude',
      skills: [
        {
          name: 'release-notes',
          description: expect.any(String),
          appliesTo: 'all their work',
          appliesHere: true,
          linkedAt: ['their user folder'],
          version: 1,
        },
      ],
    })
    expect(await call('opencode')).toMatchObject({
      skills: [
        {
          name: 'release-notes',
          linkedAt: ['their user folder (through Claude Code)'],
        },
      ],
    })
    expect(await call('codex')).toMatchObject({
      tool: 'codex',
      skills: [],
      note: 'No Pacenote skill is linked for Codex now.',
    })
  })
})

describe('skills, the edges', () => {
  it('copies a skill in by its folder name, whatever SKILL.md calls it', () => {
    const { home, dataDir, context } = setup()
    const yours = path.join(home, '.claude/skills/review-pr')
    mkdirSync(yours, { recursive: true })
    writeFileSync(
      path.join(yours, 'SKILL.md'),
      '---\nname: Review PR\ndescription: Review a pull request.\n---\nSteps.\n'
    )
    expect(skillsView(context).found[0]?.name).toBe('review-pr')
    importSkill(context, yours)
    const copied = readFileSync(
      path.join(skillDir(dataDir, 'review-pr'), 'SKILL.md'),
      'utf8'
    )
    expect(parseSkill(copied)).toMatchObject({
      name: 'review-pr',
      description: 'Review a pull request.',
      body: '\nSteps.\n',
    })
    // Yours keeps what it said
    expect(readFileSync(path.join(yours, 'SKILL.md'), 'utf8')).toContain(
      'name: Review PR'
    )
  })

  it('refuses to copy a skill linking outside its folder, and copies one linking inside', () => {
    const { dir, home, dataDir, context } = setup()
    const elsewhere = path.join(dir, 'elsewhere.md')
    writeFileSync(elsewhere, 'secret\n')
    const outside = path.join(home, '.claude/skills/outside')
    mkdirSync(outside, { recursive: true })
    writeFileSync(
      path.join(outside, 'SKILL.md'),
      '---\nname: outside\ndescription: x\n---\n'
    )
    symlinkSync(elsewhere, path.join(outside, 'notes.md'))
    expect(() => importSkill(context, outside)).toThrow(
      'links to files outside its folder'
    )
    expect(existsSync(skillDir(dataDir, 'outside'))).toBe(false)
    expect(readSkills(dataDir).skills).toEqual([])

    const inside = path.join(home, '.claude/skills/inside')
    mkdirSync(path.join(inside, 'ref'), { recursive: true })
    writeFileSync(
      path.join(inside, 'SKILL.md'),
      '---\nname: inside\ndescription: x\n---\n'
    )
    writeFileSync(path.join(inside, 'ref', 'a.md'), 'a\n')
    symlinkSync('ref/a.md', path.join(inside, 'a.md'))
    importSkill(context, inside)
    const copy = path.join(skillDir(dataDir, 'inside'), 'a.md')
    expect(lstatSync(copy).isSymbolicLink()).toBe(false)
    expect(readFileSync(copy, 'utf8')).toBe('a\n')
    // Nothing is left beside the skills from the copy
    expect(
      execFileSync('ls', ['-A', path.join(dataDir, 'skills')]).toString()
    ).toBe('inside\n')
  })

  it("counts a link leading elsewhere as yours, not Pacenote's", () => {
    const { dir, home, context } = setup()
    createSkill(context, draft())
    const other = path.join(dir, 'other-skill')
    mkdirSync(other)
    mkdirSync(path.join(home, '.claude/skills'), { recursive: true })
    symlinkSync(other, path.join(home, '.claude/skills/release-notes'))
    expect(() =>
      installSkill(context, 'release-notes', 'claude', { kind: 'user' })
    ).toThrow('A skill of yours named')
    uninstallSkill(context, 'release-notes', 'claude', { kind: 'user' })
    expect(readlinkSync(path.join(home, '.claude/skills/release-notes'))).toBe(
      other
    )
  })

  it("keeps a line of yours in .git/info/exclude, and one another worktree's link needs", () => {
    const { dir, dataDir, context } = setup()
    const folder = repo(dir, dataDir, 'ashon/payments')
    execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'x'], {
      cwd: folder,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 't',
        GIT_AUTHOR_EMAIL: 't@t',
        GIT_COMMITTER_NAME: 't',
        GIT_COMMITTER_EMAIL: 't@t',
      },
    })
    const exclude = excludeFile(folder)!
    // A line you wrote yourself, the same as the one Pacenote would write
    writeFileSync(exclude, '# mine\n/.agents/skills/deploy-check\n')
    createSkill(context, {
      ...draft('deploy-check'),
      scope: { kind: 'area', area: 'a1', repos: ['ashon/payments'] },
    })
    const place = { kind: 'repo' as const, repo: 'ashon/payments' }
    installSkill(context, 'deploy-check', 'codex', place)
    installSkill(context, 'deploy-check', 'claude', place)
    expect(readFileSync(exclude, 'utf8')).toBe(
      '# mine\n/.agents/skills/deploy-check\n\n' +
        '# Pacenote skills (linked, not yours to commit)\n' +
        '/.claude/skills/deploy-check\n'
    )
    uninstallSkill(context, 'deploy-check', 'codex', place)
    expect(readFileSync(exclude, 'utf8')).toContain(
      '# mine\n/.agents/skills/deploy-check\n'
    )

    // Another worktree shares the exclude, with a link of Pacenote's there
    const tree = path.join(dir, 'work', 'payments-tree')
    execFileSync('git', ['worktree', 'add', '-q', tree], { cwd: folder })
    expect(realpathSync(excludeFile(tree)!)).toBe(realpathSync(exclude))
    mkdirSync(path.join(tree, '.claude/skills'), { recursive: true })
    symlinkSync(
      skillDir(dataDir, 'deploy-check'),
      path.join(tree, '.claude/skills/deploy-check')
    )
    uninstallSkill(context, 'deploy-check', 'claude', place)
    expect(readFileSync(exclude, 'utf8')).toContain(
      '/.claude/skills/deploy-check'
    )
    execFileSync('rm', [path.join(tree, '.claude/skills/deploy-check')])
    letIntoGit(folder, '.claude/skills/deploy-check', () => false)
    expect(readFileSync(exclude, 'utf8')).toBe(
      '# mine\n/.agents/skills/deploy-check\n'
    )
  })

  it('shows a broken opencode link of its own even where Claude Code covers it', () => {
    const { home, dataDir, context } = setup()
    createSkill(context, draft())
    installSkill(context, 'release-notes', 'opencode', { kind: 'user' })
    installSkill(context, 'release-notes', 'claude', { kind: 'user' })
    const own = path.join(home, '.config/opencode/skills/release-notes')
    execFileSync('rm', [own])
    symlinkSync(path.join(dataDir, 'skills', 'moved'), own)
    expect(healthOf(skillsView(context).skills[0]!.places, 'opencode')).toBe(
      'broken'
    )
    repairSkill(context, 'release-notes')
    // Repaired by taking it out: Claude Code's link covers opencode
    expect(existsSync(own)).toBe(false)
    expect(healthOf(skillsView(context).skills[0]!.places, 'opencode')).toBe(
      'via-claude'
    )
  })

  it('checks what the window sends, and words file errors', () => {
    const { home, dataDir, context } = setup()
    const calls = skillCalls(() => context)
    const call = (channel: string, ...args: unknown[]) =>
      calls[`pacenote:skills:${channel}`]!(...args)
    const bad = { error: "That change to a skill can't be made." }
    expect(
      call('create', { ...draft(), scope: { kind: 'everywhere' } })
    ).toEqual(bad)
    expect(call('create', { ...draft(), text: 42 })).toEqual(bad)
    expect(call('get', '../etc')).toEqual({
      error: `"../etc" can't be a skill's name: use lower-case letters, digits and - (up to 64).`,
    })
    expect(readSkills(dataDir).skills).toEqual([])
    expect(call('create', draft())).toMatchObject({
      skills: [{ name: 'release-notes' }],
    })
    expect(call('install', 'release-notes', 'vim', { kind: 'user' })).toEqual(
      bad
    )
    expect(
      call('install', 'release-notes', 'claude', { kind: 'repo', repo: '../x' })
    ).toEqual(bad)
    expect(call('set-state', 'release-notes', 'gone')).toEqual(bad)
    expect(call('revert', 'release-notes', 1.5)).toEqual(bad)
    expect(call('import', 'relative/path')).toEqual(bad)
    expect(readSkills(dataDir).skills[0]).toMatchObject({
      state: 'draft',
      installs: [],
    })
    // ~/.claude/skills is a file: said so, not as a raw error
    mkdirSync(path.join(home, '.claude'), { recursive: true })
    writeFileSync(path.join(home, '.claude/skills'), 'not a folder')
    const refused = call('install', 'release-notes', 'claude', {
      kind: 'user',
    }) as { error: string }
    expect(refused.error).toMatch(/is a file where a folder should be\.$/)
    expect(refused.error).not.toContain('ENOTDIR')
  })

  it('counts a Codex read of SKILL.md, not a write, and typed names only when they are skills', () => {
    expect(codexSkills('rm .agents/skills/a/SKILL.md')).toEqual([])
    expect(codexSkills('echo x > .agents/skills/a/SKILL.md')).toEqual([])
    expect(codexSkills('cat x && rm .agents/skills/a/SKILL.md')).toEqual([])
    expect(codexSkills('cat /p/myskills/a/SKILL.md')).toEqual([])
    expect(codexSkills('sed -n 1,80p "/p/.agents/skills/a/SKILL.md"')).toEqual([
      'a',
    ])
    expect(
      codexSkills('{"cmd":\\"ls\\nhead -40 skills/b/SKILL.md\\"}')
    ).toEqual(['b'])
    expect(
      countedUses(
        [
          { name: 'effort', typed: true },
          { name: 'release-notes', typed: true },
          { name: 'rex' },
        ],
        new Set(['release-notes'])
      ).map((u) => u.name)
    ).toEqual(['release-notes', 'rex'])
  })
})

describe('skills, after a cut-short change', () => {
  it('lets a new or copied skill take the place of a folder with no record, and sweeps old copies', () => {
    const { home, dataDir, context } = setup()
    // The app quit between writing the folder and keeping its record
    const orphan = skillDir(dataDir, 'release-notes')
    mkdirSync(orphan, { recursive: true })
    writeFileSync(path.join(orphan, 'stray.txt'), 'x\n')
    createSkill(context, draft())
    expect(existsSync(path.join(orphan, 'stray.txt'))).toBe(false)
    expect(readFileSync(path.join(orphan, 'SKILL.md'), 'utf8')).toContain(
      'name: release-notes'
    )

    mkdirSync(skillDir(dataDir, 'review-pr'), { recursive: true })
    writeFileSync(path.join(skillDir(dataDir, 'review-pr'), 'old.md'), 'x\n')
    const yours = path.join(home, '.claude/skills/review-pr')
    mkdirSync(yours, { recursive: true })
    writeFileSync(
      path.join(yours, 'SKILL.md'),
      '---\nname: review-pr\ndescription: Review.\n---\n'
    )
    importSkill(context, yours)
    expect(
      existsSync(path.join(skillDir(dataDir, 'review-pr'), 'old.md'))
    ).toBe(false)
    expect(readSkills(dataDir).skills.map((s) => s.name)).toEqual([
      'release-notes',
      'review-pr',
    ])

    const stale = path.join(dataDir, 'skills', '.import-1-1')
    const fresh = path.join(dataDir, 'skills', '.import-2-2')
    mkdirSync(stale)
    mkdirSync(fresh)
    const old = new Date(Date.now() - 2 * 60 * 60_000)
    utimesSync(stale, old, old)
    skillsView(context)
    expect(existsSync(stale)).toBe(false)
    // One that may still be copying stays
    expect(existsSync(fresh)).toBe(true)
  })

  it('words a folder in the way, with ~ for your home', () => {
    const home = '/Users/someone'
    const notEmpty = Object.assign(new Error('ENOTEMPTY: raw'), {
      code: 'ENOTEMPTY',
      path: `${home}/.pacenote/skills/x`,
    })
    expect(skillErrorWords(notEmpty, 'en', home)).toBe(
      '~/.pacenote/skills/x is already there.'
    )
    expect(skillErrorWords(new TypeError('boom'), 'ko', home)).toBe(
      'Pacenote가 스킬 파일을 바꾸지 못했어요.'
    )
  })
})
