import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { repoFolder } from '../tasks/folders.js'
import { skillDir, skillsRoot } from './files.js'
import type {
  SkillHealth,
  SkillPlace,
  SkillPlaceView,
  SkillRecord,
  SkillTool,
} from './types.js'
import { SKILL_TOOLS } from './types.js'

/**
 * Where each tool loads skills from, and Pacenote's links there. A link is
 * the skill's whole folder (Codex does not follow a linked SKILL.md, all three
 * follow a linked folder). Pacenote only ever takes out a link of its own: a
 * symbolic link that leads into its skills folder.
 */

/** Each tool's skills folder for all your work, and in a repository */
const USER_DIRS: Record<SkillTool, string[]> = {
  claude: ['.claude', 'skills'],
  codex: ['.agents', 'skills'],
  opencode: ['.config', 'opencode', 'skills'],
}
const REPO_DIRS: Record<SkillTool, string[]> = {
  claude: ['.claude', 'skills'],
  codex: ['.agents', 'skills'],
  opencode: ['.opencode', 'skills'],
}
/** What shows a tool is on this Mac: its own folder in your home */
const TOOL_HOMES: Record<SkillTool, string[]> = {
  claude: ['.claude'],
  codex: ['.codex'],
  opencode: ['.config', 'opencode'],
}

export const userSkillsDir = (home: string, tool: SkillTool) =>
  path.join(home, ...USER_DIRS[tool])

export const repoSkillsDir = (folder: string, tool: SkillTool) =>
  path.join(folder, ...REPO_DIRS[tool])

export const toolInstalled = (home: string, tool: SkillTool) =>
  existsSync(path.join(home, ...TOOL_HOMES[tool]))

export interface LinkContext {
  dataDir: string
  home: string
}

/** A place's folder (the repository's on this Mac), if there is one */
export function placeFolder(
  context: LinkContext,
  place: SkillPlace
): string | undefined {
  if (place.kind === 'user') return context.home
  const folder = repoFolder(context.dataDir, place.repo)
  return folder && existsSync(folder) ? folder : undefined
}

/** Where a skill's link goes for a tool at a place */
export function linkPath(
  context: LinkContext,
  name: string,
  tool: SkillTool,
  place: SkillPlace
): string | undefined {
  const folder = placeFolder(context, place)
  if (!folder) return undefined
  return path.join(
    place.kind === 'user'
      ? userSkillsDir(folder, tool)
      : repoSkillsDir(folder, tool),
    name
  )
}

const realOr = (file: string) => {
  try {
    return realpathSync(file)
  } catch {
    return path.resolve(file)
  }
}

/** Where a symbolic link leads, or undefined for anything else */
function linkTarget(file: string): string | undefined {
  try {
    if (!lstatSync(file).isSymbolicLink()) return undefined
    return path.resolve(path.dirname(file), readlinkSync(file))
  } catch {
    return undefined
  }
}

const inside = (file: string, folder: string) =>
  file === folder || file.startsWith(folder + path.sep)

/** Whether file is a link of Pacenote's: one leading into its skills */
export function isOurLink(dataDir: string, file: string): boolean {
  const target = linkTarget(file)
  if (!target) return false
  const root = skillsRoot(dataDir)
  return inside(target, root) || inside(target, realOr(root))
}

export type LinkState = 'ours' | 'broken' | 'none' | 'taken'

/** What is at a link's path for a skill */
export function linkState(
  dataDir: string,
  file: string,
  name: string
): LinkState {
  if (!existsSync(file) && !linkTarget(file)) return 'none'
  if (!isOurLink(dataDir, file)) return 'taken'
  const target = linkTarget(file) as string
  const folder = skillDir(dataDir, name)
  const leads = target === folder || realOr(target) === realOr(folder)
  return leads && existsSync(path.join(folder, 'SKILL.md')) ? 'ours' : 'broken'
}

/** The places a skill's scope covers */
export function scopePlaces(skill: SkillRecord): SkillPlace[] {
  return skill.scope.kind === 'all'
    ? [{ kind: 'user' }]
    : skill.scope.repos.map((repo) => ({ kind: 'repo', repo }))
}

export const samePlace = (a: SkillPlace, b: SkillPlace) =>
  a.kind === b.kind &&
  (a.kind === 'user' ||
    a.repo.toLowerCase() === (b as typeof a).repo.toLowerCase())

const wanted = (skill: SkillRecord, tool: SkillTool, place: SkillPlace) =>
  skill.installs.some((i) => i.tool === tool && samePlace(i.place, place))

/**
 * Whether opencode loads a skill at a place through Claude Code's link there:
 * opencode reads .claude/skills too (and ~/.claude/skills), so it needs no
 * link of its own where Claude Code has Pacenote's
 */
export function viaClaude(
  context: LinkContext,
  name: string,
  place: SkillPlace
): boolean {
  const claude = linkPath(context, name, 'claude', place)
  return Boolean(claude) && linkState(context.dataDir, claude!, name) === 'ours'
}

/** How each tool stands at each place a skill's scope covers */
export function placeViews(
  context: LinkContext,
  skill: SkillRecord
): SkillPlaceView[] {
  const linked = skill.state === 'in-use'
  return scopePlaces(skill).flatMap((place) =>
    SKILL_TOOLS.map((tool): SkillPlaceView => {
      const file = linkPath(context, skill.name, tool, place)
      const at = { tool, place, ...(file ? { path: file } : {}) }
      if (!toolInstalled(context.home, tool))
        return { ...at, health: 'no-tool' }
      if (!file) return { ...at, health: 'no-folder' }
      const state = linkState(context.dataDir, file, skill.name)
      let health: SkillHealth
      // opencode loads what Claude Code's link has, asked for or not; a
      // broken link of its own still shows, to be repaired
      const throughClaude =
        linked &&
        tool === 'opencode' &&
        state === 'none' &&
        viaClaude(context, skill.name, place)
      if (throughClaude) health = 'via-claude'
      else if (!linked || !wanted(skill, tool, place))
        health = state === 'taken' ? 'taken' : 'off'
      else if (state === 'ours') health = 'linked'
      else if (state === 'taken') health = 'taken'
      else health = state === 'broken' ? 'broken' : 'missing'
      return { ...at, health }
    })
  )
}

/** Why a link could not be made */
export type LinkRefusal = 'taken' | 'no-folder' | 'no-tool'

/**
 * Links a skill for a tool at a place (again, if a link of Pacenote's is
 * there). opencode gets none where Claude Code's link covers it. A repository's
 * link is kept out of git (.git/info/exclude).
 */
export function link(
  context: LinkContext,
  name: string,
  tool: SkillTool,
  place: SkillPlace
): { path: string } | { refused: LinkRefusal } {
  if (!toolInstalled(context.home, tool)) return { refused: 'no-tool' }
  const file = linkPath(context, name, tool, place)
  if (!file) return { refused: 'no-folder' }
  const state = linkState(context.dataDir, file, name)
  if (state === 'taken') return { refused: 'taken' }
  if (state === 'ours') return { path: file }
  if (state === 'broken') rmSync(file, { force: true })
  if (tool === 'opencode' && viaClaude(context, name, place))
    return { path: file }
  mkdirSync(path.dirname(file), { recursive: true })
  symlinkSync(skillDir(context.dataDir, name), file, 'dir')
  if (place.kind === 'repo') {
    const folder = placeFolder(context, place) as string
    keepOutOfGit(folder, path.relative(folder, file))
  }
  return { path: file }
}

/** Takes a link of Pacenote's out, and its line in .git/info/exclude */
export function unlink(
  context: LinkContext,
  name: string,
  tool: SkillTool,
  place: SkillPlace
): void {
  const file = linkPath(context, name, tool, place)
  if (!file || !isOurLink(context.dataDir, file)) return
  rmSync(file, { force: true })
  if (place.kind === 'repo') {
    const folder = placeFolder(context, place) as string
    const relative = path.relative(folder, file)
    letIntoGit(folder, relative, (worktree) =>
      isOurLink(context.dataDir, path.join(worktree, relative))
    )
  }
}

const EXCLUDE_MARK = '# Pacenote skills (linked, not yours to commit)'

/** A repository's git folder that its worktrees share (where info/ is) */
export function gitCommonDir(folder: string): string | undefined {
  const dotGit = path.join(folder, '.git')
  try {
    if (!statSync(dotGit).isFile()) return dotGit
    const pointer = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, 'utf8'))?.[1]
    if (!pointer) return undefined
    const gitDir = path.resolve(folder, pointer.trim())
    const common = path.join(gitDir, 'commondir')
    return existsSync(common)
      ? path.resolve(gitDir, readFileSync(common, 'utf8').trim())
      : gitDir
  } catch {
    return undefined
  }
}

/** The info/exclude a repository's worktrees all read */
export function excludeFile(folder: string): string | undefined {
  const common = gitCommonDir(folder)
  return common && path.join(common, 'info', 'exclude')
}

/** The folders of the worktrees that share a common git folder */
export function worktreeFolders(common: string): string[] {
  const folders = path.basename(common) === '.git' ? [path.dirname(common)] : []
  const listed = path.join(common, 'worktrees')
  let names: string[] = []
  try {
    names = readdirSync(listed)
  } catch {
    // No other worktrees
  }
  for (const name of names) {
    try {
      const gitFile = readFileSync(path.join(listed, name, 'gitdir'), 'utf8')
      folders.push(path.dirname(gitFile.trim()))
    } catch {
      // A worktree being removed
    }
  }
  return folders
}

const excludeLine = (relative: string) =>
  `/${relative.split(path.sep).join('/')}`

function readLines(file: string): string[] {
  try {
    const text = readFileSync(file, 'utf8')
    return text ? text.replace(/\n$/, '').split('\n') : []
  } catch {
    return []
  }
}

/** Where Pacenote's block is: its mark and the lines after it it wrote */
function ourBlock(lines: string[]): { at: number; end: number } | undefined {
  const at = lines.indexOf(EXCLUDE_MARK)
  if (at === -1) return undefined
  let end = at + 1
  while ((lines[end] ?? '').startsWith('/')) end++
  return { at, end }
}

/**
 * Keeps a link out of git: a line in Pacenote's block of info/exclude,
 * unless the file already has that line (yours, or the block's)
 */
export function keepOutOfGit(folder: string, relative: string): void {
  const file = excludeFile(folder)
  if (!file) return
  const line = excludeLine(relative)
  const lines = readLines(file)
  if (lines.includes(line)) return
  const block = ourBlock(lines)
  if (block) lines.splice(block.end, 0, line)
  else {
    while (lines.length && lines.at(-1) === '') lines.pop()
    lines.push(...(lines.length ? [''] : []), EXCLUDE_MARK, line)
  }
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, `${lines.join('\n')}\n`)
}

/**
 * Takes a link's line out of Pacenote's block, once no worktree sharing the
 * file still has a link of Pacenote's there (stillLinked); a line of yours,
 * outside the block, stays. An empty block goes too.
 */
export function letIntoGit(
  folder: string,
  relative: string,
  stillLinked: (worktree: string) => boolean
): void {
  const common = gitCommonDir(folder)
  if (!common) return
  const file = path.join(common, 'info', 'exclude')
  const line = excludeLine(relative)
  const lines = readLines(file)
  const block = ourBlock(lines)
  if (!block) return
  const at = lines.indexOf(line, block.at + 1)
  if (at === -1 || at >= block.end) return
  if (worktreeFolders(common).some(stillLinked)) return
  lines.splice(at, 1)
  if (block.end - 1 === block.at + 1) {
    // The block is empty now: its mark and the blank line before it go too
    lines.splice(block.at, 1)
    if (block.at > 0 && lines[block.at - 1] === '')
      lines.splice(block.at - 1, 1)
  }
  writeFileSync(file, lines.length ? `${lines.join('\n')}\n` : '')
}
