import { statSync } from 'node:fs'
import path from 'node:path'
import { localized, type Locale } from '../i18n/locale.js'
import { text } from './skills.text.js'
import {
  SKILL_NAME,
  SKILL_TOOLS,
  type SkillPlace,
  type SkillScope,
  type SkillState,
  type SkillTool,
} from './types.js'

/**
 * A change to a skill that can't happen, worded for the app (the message is
 * the user's to read)
 */
export class SkillError extends Error {}

/**
 * What the app shows for an error: a SkillError as worded; a file error by
 * its code and the folder it was about (never the raw message); anything else
 * as the files not changing
 */
export function skillErrorWords(
  error: unknown,
  locale?: Locale,
  home?: string
): string {
  const t = localized(text, locale)
  const shortPath = (file: string) => shortened(file, home)
  if (error instanceof SkillError) return error.message
  const fsError = error as NodeJS.ErrnoException
  const where = fsError?.path ? shortPath(fsError.path) : ''
  switch (where && fsError.code) {
    case 'ENOENT':
      return path.basename(fsError.path as string) === 'SKILL.md'
        ? t.noSkillMd(shortPath(path.dirname(fsError.path as string)))
        : t.notFound
    case 'EACCES':
    case 'EPERM':
      return t.noAccess(where)
    case 'ENOTDIR':
      return t.notAFolder(where)
    case 'ENOTEMPTY':
      return t.exists(where)
    case 'EEXIST':
      // Making a folder where a file is (mkdir says it exists)
      return isFile(fsError.path as string)
        ? t.notAFolder(where)
        : t.exists(where)
    default:
      return t.filesFailed
  }
}

const isFile = (file: string) => {
  try {
    return !statSync(file).isDirectory()
  } catch {
    return false
  }
}

/** A path as the app shows it: ~ for your home */
function shortened(file: string, home: string | undefined): string {
  return home && (file === home || file.startsWith(home + path.sep))
    ? `~${file.slice(home.length)}`
    : file
}

const STATES: readonly SkillState[] = ['draft', 'in-use', 'resting', 'deleted']
/** owner/name, neither part . or .. */
const REPO = /^(?!\.\.?\/)[\w.-]+\/(?!\.\.?$)[\w.-]+$/
const TEXT_LIMIT = 256 * 1024

/** Checks what the window sent, before anything is read or written */
export const check = {
  name(value: unknown, locale?: Locale): string {
    if (typeof value === 'string' && SKILL_NAME.test(value)) return value
    throw new SkillError(
      typeof value === 'string' && value.length <= 200
        ? localized(text, locale).badName(value)
        : localized(text, locale).badInput
    )
  },
  tool(value: unknown, locale?: Locale): SkillTool {
    if (SKILL_TOOLS.includes(value as SkillTool)) return value as SkillTool
    throw bad(locale)
  },
  state(value: unknown, locale?: Locale): SkillState {
    if (STATES.includes(value as SkillState)) return value as SkillState
    throw bad(locale)
  },
  place(value: unknown, locale?: Locale): SkillPlace {
    const place = value as Partial<{ kind: string; repo: unknown }> | null
    if (place?.kind === 'user') return { kind: 'user' }
    if (
      place?.kind === 'repo' &&
      typeof place.repo === 'string' &&
      REPO.test(place.repo)
    )
      return { kind: 'repo', repo: place.repo }
    throw bad(locale)
  },
  scope(value: unknown, locale?: Locale): SkillScope {
    const scope = value as Partial<{
      kind: string
      area: unknown
      repos: unknown
    }> | null
    if (scope?.kind === 'all') return { kind: 'all' }
    if (
      scope?.kind === 'area' &&
      typeof scope.area === 'string' &&
      scope.area.length > 0 &&
      scope.area.length <= 200 &&
      Array.isArray(scope.repos) &&
      scope.repos.length <= 100 &&
      scope.repos.every((r) => typeof r === 'string' && REPO.test(r))
    )
      return { kind: 'area', area: scope.area, repos: [...scope.repos] }
    throw bad(locale)
  },
  text(value: unknown, locale?: Locale): string {
    if (typeof value === 'string' && value.length <= TEXT_LIMIT) return value
    throw bad(locale)
  },
  line(value: unknown, locale?: Locale): string {
    if (typeof value === 'string' && value.length <= 1024) return value
    throw bad(locale)
  },
  version(value: unknown, locale?: Locale): number {
    if (Number.isInteger(value) && (value as number) > 0) return value as number
    throw bad(locale)
  },
  path(value: unknown, locale?: Locale): string {
    if (typeof value === 'string' && path.isAbsolute(value)) return value
    throw bad(locale)
  },
  /** A task or a session among a repeat's evidence */
  ref(value: unknown, locale?: Locale): { task: string } | { session: string } {
    const ref = (value ?? {}) as Partial<Record<'task' | 'session', unknown>>
    const id = (v: unknown) =>
      typeof v === 'string' && v.length > 0 && v.length <= 200
    if (id(ref.task) && ref.session === undefined)
      return { task: ref.task as string }
    if (id(ref.session) && ref.task === undefined)
      return { session: ref.session as string }
    throw bad(locale)
  },
  /** A yes or no that may be left out (no) */
  flag(value: unknown, locale?: Locale): boolean {
    if (value === undefined || typeof value === 'boolean') return !!value
    throw bad(locale)
  },
}

const bad = (locale?: Locale) =>
  new SkillError(localized(text, locale).badInput)
