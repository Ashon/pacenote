import { changeReview, readReview, tuneApplies } from './review-file.js'
import { uses30 } from './uses-file.js'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs'
import path from 'node:path'
import { localized, type Locale } from '../i18n/locale.js'
import { readJson, withFileLock, writeJson } from '../json-file.js'
import { readYou } from '../you/store.js'
import {
  parseSkill,
  readSkillText,
  readVersion,
  skillDir,
  skillsRoot,
  skillText,
  writeNewSkill,
  writeSkillText,
} from './files.js'
import { findSkills } from './found.js'
import {
  link,
  type LinkContext,
  type LinkRefusal,
  placeViews,
  samePlace,
  unlink,
  userSkillsDir,
  toolInstalled,
} from './links.js'
import { SkillError } from './check.js'
import { text } from './skills.text.js'
import {
  SKILL_NAME,
  SKILL_TOOLS,
  type SkillDetail,
  type SkillPlace,
  type SkillRecord,
  type SkillScope,
  type SkillsFile,
  type SkillState,
  type SkillsView,
  type SkillTool,
  type SkillView,
} from './types.js'

/**
 * skills.json: the skills Pacenote keeps (their files in skills/<name>), where
 * each is linked and how it changed. The desktop app changes it; the MCP
 * server reads it, and writes drafts (save_skill, later). Each change runs
 * under its lock.
 */
export const SKILLS_FILE = 'skills.json'

export interface SkillsContext extends LinkContext {
  locale?: Locale
  now?: () => Date
}

const fileOf = (dataDir: string) => path.join(dataDir, SKILLS_FILE)

export function readSkills(dataDir: string): SkillsFile {
  const file = readJson<Partial<SkillsFile>>(fileOf(dataDir), {})
  return {
    version: 1,
    skills: Array.isArray(file.skills) ? file.skills : [],
  }
}

/** Changes skills.json under its lock */
export function changeSkills<T>(
  dataDir: string,
  change: (file: SkillsFile) => T
): T {
  return withFileLock(fileOf(dataDir), () => {
    const file = readSkills(dataDir)
    const result = change(file)
    writeJson(fileOf(dataDir), file)
    return result
  })
}

const words = (context: SkillsContext) => localized(text, context.locale)
const nowOf = (context: SkillsContext) =>
  (context.now ?? (() => new Date()))().toISOString()

function skillOf(
  file: SkillsFile,
  name: string,
  context: SkillsContext
): SkillRecord {
  const skill = file.skills.find((s) => s.name === name)
  if (!skill) throw new SkillError(words(context).noSkill(name))
  return skill
}

/** Checks a new skill's name: the tools' rule, and none kept by it */
function checkName(file: SkillsFile, name: string, context: SkillsContext) {
  const t = words(context)
  if (!SKILL_NAME.test(name)) throw new SkillError(t.badName(name))
  const kept = file.skills.find((s) => s.name === name)
  if (kept)
    throw new SkillError(
      kept.state === 'deleted' ? t.nameKeptDeleted(name) : t.nameKept(name)
    )
}

function refusal(
  refused: LinkRefusal,
  name: string,
  place: SkillPlace,
  context: SkillsContext
): SkillError {
  const t = words(context)
  return new SkillError(
    refused === 'taken'
      ? t.taken(name)
      : refused === 'no-tool'
        ? t.noTool
        : t.noFolder(place.kind === 'repo' ? place.repo : '~')
  )
}

/**
 * Each skill with how its links stand, your tools and your own skills (found:
 * false leaves those out, for a reader that does not offer to copy them)
 */
export function skillsView(
  context: SkillsContext,
  { found = true }: { found?: boolean } = {}
): SkillsView {
  const { dataDir, home } = context
  sweepCopies(dataDir)
  const file = readSkills(dataDir)
  const areas = new Map(readYou(dataDir).areas.map((a) => [a.id, a.name]))
  const used = uses30(dataDir, Date.parse(nowOf(context)))
  const tunes = readReview(dataDir).tunes
  // A change proposed for the skill as it is: its version, its text
  const tuneFor = (skill: SkillRecord) => {
    const tune = tunes[skill.name]?.tune
    return tune && tuneApplies(dataDir, skill, tune) ? tune : undefined
  }
  const skills = file.skills.map((skill): SkillView => {
    const areaName =
      skill.scope.kind === 'area' ? areas.get(skill.scope.area) : undefined
    const tune = tuneFor(skill)
    return {
      ...skill,
      ...(areaName ? { areaName } : {}),
      places: placeViews(context, skill),
      uses30: used.get(skill.name) ?? 0,
      // A change your AI proposed for the version it is at
      ...(tune ? { tune: { why: tune.why } } : {}),
    }
  })
  const kept = new Set(file.skills.map((s) => s.name))
  return {
    skills,
    tools: SKILL_TOOLS.map((tool) => ({
      tool,
      installed: toolInstalled(home, tool),
      userDir: userSkillsDir(home, tool),
    })),
    found: found ? findSkills(dataDir, home, (name) => kept.has(name)) : [],
    at: nowOf(context),
  }
}

export function skillDetail(context: SkillsContext, name: string): SkillDetail {
  const view = skillsView(context)
  const skill = view.skills.find((s) => s.name === name)
  if (!skill) throw new SkillError(words(context).noSkill(name))
  let skillMd = ''
  try {
    skillMd = readSkillText(context.dataDir, name)
  } catch {
    // Its folder is gone: shown as broken, with nothing to edit
  }
  return { skill, text: skillMd }
}

/**
 * A new skill: its folder with SKILL.md (frontmatter from name and
 * description, then body), kept as a draft, linked nowhere yet
 */
export function createSkill(
  context: SkillsContext,
  draft: {
    name: string
    description: string
    text: string
    scope: SkillScope
    origin?: SkillRecord['origin']
    by?: 'you' | 'pace'
  }
): SkillRecord {
  const name = draft.name.trim()
  const description = draft.description.trim()
  return changeSkills(context.dataDir, (file) => {
    checkName(file, name, context)
    if (!description) throw new SkillError(words(context).noDescription)
    clearOrphan(context.dataDir, name)
    writeNewSkill(
      context.dataDir,
      name,
      skillText(name, description, draft.text)
    )
    const at = nowOf(context)
    const skill: SkillRecord = {
      name,
      description,
      scope: draft.scope,
      origin: draft.origin ?? { kind: 'manual' },
      createdAt: at,
      updatedAt: at,
      version: 1,
      history: [{ version: 1, at, by: draft.by ?? 'you' }],
      state: 'draft',
      installs: [],
    }
    file.skills.push(skill)
    return skill
  })
}

/**
 * Keeps SKILL.md as written (the whole file): a new version, the one before
 * kept for undo. It must keep its name; its description follows the file.
 */
export function editSkill(
  context: SkillsContext,
  name: string,
  skillMd: string,
  change: { by?: 'you' | 'pace'; why?: string; expect?: number } = {}
): SkillRecord {
  return changeSkills(context.dataDir, (file) => {
    const skill = skillOf(file, name, context)
    // Saved for a version: refused when it moved on meanwhile
    if (change.expect !== undefined && skill.version !== change.expect)
      throw new SkillError(words(context).moved(skill.version))
    const parsed = parseSkill(skillMd)
    const t = words(context)
    if (parsed.name !== name) throw new SkillError(t.renamed(name))
    if (!parsed.description?.trim()) throw new SkillError(t.noDescription)
    if (!existsSync(skillDir(context.dataDir, name)))
      throw new SkillError(t.notFound)
    writeSkillText(context.dataDir, name, skillMd, skill.version)
    const at = nowOf(context)
    skill.version += 1
    skill.description = parsed.description.trim()
    skill.updatedAt = at
    skill.history.push({
      version: skill.version,
      at,
      by: change.by ?? 'you',
      ...(change.why ? { why: change.why } : {}),
    })
    return skill
  })
}

/** Goes back to an earlier version, as a new one */
export function revertSkill(
  context: SkillsContext,
  name: string,
  version: number
): SkillRecord {
  const before = readVersion(context.dataDir, name, version)
  if (before === undefined)
    throw new SkillError(words(context).noVersion(version))
  return editSkill(context, name, before, { why: `back to ${version}` })
}

/** Links a skill for a tool at a place, and keeps it in use */
export function installSkill(
  context: SkillsContext,
  name: string,
  tool: SkillTool,
  place: SkillPlace
): SkillRecord {
  return changeSkills(context.dataDir, (file) => {
    const skill = skillOf(file, name, context)
    if (skill.state === 'deleted')
      throw new SkillError(words(context).deleted(name))
    const done = link(context, name, tool, place)
    if ('refused' in done) throw refusal(done.refused, name, place, context)
    const at = nowOf(context)
    if (
      !skill.installs.some((i) => i.tool === tool && samePlace(i.place, place))
    )
      skill.installs.push({ tool, place, path: done.path, at })
    if (skill.state !== 'in-use') {
      // Its other wanted links come back with it (resting, then in use)
      relink(context, skill)
      skill.state = 'in-use'
    }
    skill.updatedAt = at
    return skill
  })
}

/** Takes Pacenote's link out for a tool at a place */
export function uninstallSkill(
  context: SkillsContext,
  name: string,
  tool: SkillTool,
  place: SkillPlace
): SkillRecord {
  return changeSkills(context.dataDir, (file) => {
    const skill = skillOf(file, name, context)
    unlink(context, name, tool, place)
    skill.installs = skill.installs.filter(
      (i) => !(i.tool === tool && samePlace(i.place, place))
    )
    skill.updatedAt = nowOf(context)
    return skill
  })
}

/** Links each wanted place again; what can't be linked shows in its health */
function relink(context: SkillsContext, skill: SkillRecord): void {
  for (const install of skill.installs)
    link(context, skill.name, install.tool, install.place)
}

function unlinkAll(context: SkillsContext, skill: SkillRecord): void {
  for (const install of skill.installs)
    unlink(context, skill.name, install.tool, install.place)
}

/**
 * in-use links it again where it was wanted; resting and deleted take its
 * links out (kept in the record, for when it is back). Deleted hides it; its
 * folder stays, so it can come back.
 */
export function setSkillState(
  context: SkillsContext,
  name: string,
  state: SkillState,
  why?: string
): SkillRecord {
  // A deleted skill's proposed change goes with it
  if (state === 'deleted')
    changeReview(context.dataDir, (file) => {
      delete file.tunes[name]
    })
  return changeSkills(context.dataDir, (file) => {
    const skill = skillOf(file, name, context)
    const at = nowOf(context)
    if (state === 'in-use') relink(context, skill)
    else unlinkAll(context, skill)
    skill.state = state
    if (state === 'deleted') {
      skill.deletedAt = at
      if (why?.trim()) skill.deletedWhy = why.trim()
      else delete skill.deletedWhy
    } else {
      delete skill.deletedAt
      delete skill.deletedWhy
    }
    skill.updatedAt = at
    return skill
  })
}

/** Links again what is missing or broken for a skill in use */
export function repairSkill(context: SkillsContext, name: string): SkillRecord {
  return changeSkills(context.dataDir, (file) => {
    const skill = skillOf(file, name, context)
    if (skill.state === 'in-use') relink(context, skill)
    return skill
  })
}

/**
 * Copies a skill of yours in (one findSkills found), for all your work, by
 * its folder's name (the name the tools know it by; SKILL.md is made to say
 * the same). Yours stays as it is, and the tool keeps loading it; Pacenote's
 * copy starts as a draft. It is copied beside the skills first and moved in
 * under the lock, so a large one doesn't hold others up. A skill whose links
 * lead outside its own folder isn't copied: following them would copy files
 * from elsewhere, and keeping them would break once linked from another place.
 */
export function importSkill(context: SkillsContext, from: string): SkillRecord {
  const { dataDir, home } = context
  const found = findSkills(dataDir, home, () => false).find(
    (skill) => path.resolve(skill.path) === path.resolve(from)
  )
  if (!found) throw new SkillError(words(context).notFound)
  const name = found.name
  checkName(readSkills(dataDir), name, context)
  const source = realpathSync(found.path)
  if (linksOutside(source))
    throw new SkillError(words(context).linksOutside(name))
  const copy = path.join(
    skillsRoot(dataDir),
    `.import-${process.pid}-${Date.now()}`
  )
  mkdirSync(skillsRoot(dataDir), { recursive: true })
  try {
    cpSync(source, copy, {
      recursive: true,
      dereference: true,
      filter: (file) => path.basename(file) !== '.git',
    })
    return changeSkills(dataDir, (file) => {
      checkName(file, name, context)
      clearOrphan(dataDir, name)
      renameSync(copy, skillDir(dataDir, name))
      const parsed = parseSkill(readSkillText(dataDir, name))
      const description = (parsed.description ?? found.description).trim()
      // The tools find it by its folder's name: SKILL.md says the same
      if (parsed.name !== name)
        writeNewSkill(dataDir, name, skillText(name, description, parsed.body))
      const at = nowOf(context)
      const skill: SkillRecord = {
        name,
        description,
        scope: { kind: 'all' },
        origin: { kind: 'imported', from: found.path },
        createdAt: at,
        updatedAt: at,
        version: 1,
        history: [{ version: 1, at, by: 'you' }],
        state: 'draft',
        installs: [],
      }
      file.skills.push(skill)
      return skill
    })
  } finally {
    rmSync(copy, { recursive: true, force: true })
  }
}

/**
 * A skill's folder with no record (an import or a new skill cut short, the
 * app quit between writing it and keeping it): nothing of Pacenote's uses it,
 * as only a kept skill is linked, so a new one by that name takes its place.
 * Call under the lock, once checkName found no record by the name.
 */
function clearOrphan(dataDir: string, name: string): void {
  rmSync(skillDir(dataDir, name), { recursive: true, force: true })
}

/** An import's copy left an hour or more ago: its import was cut short */
const STALE_COPY_MS = 60 * 60_000

/** Takes out the copies imports cut short left beside the skills */
function sweepCopies(dataDir: string, now = Date.now()): void {
  let names: string[]
  try {
    names = readdirSync(skillsRoot(dataDir))
  } catch {
    return
  }
  for (const name of names) {
    if (!name.startsWith('.import-')) continue
    const copy = path.join(skillsRoot(dataDir), name)
    try {
      if (now - statSync(copy).mtimeMs >= STALE_COPY_MS)
        rmSync(copy, { recursive: true, force: true })
    } catch {
      // Gone meanwhile
    }
  }
}

/** Whether a folder has a link leading outside it (or to nothing) */
function linksOutside(root: string): boolean {
  const walk = (folder: string): boolean =>
    readdirSync(folder, { withFileTypes: true }).some((entry) => {
      if (entry.name === '.git') return false
      const file = path.join(folder, entry.name)
      if (entry.isSymbolicLink()) {
        try {
          const target = realpathSync(file)
          return !(target === root || target.startsWith(root + path.sep))
        } catch {
          return true
        }
      }
      return entry.isDirectory() && walk(file)
    })
  return walk(root)
}
