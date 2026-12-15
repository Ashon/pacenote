import path from 'node:path'
import { readJson, withFileLock, writeJsonIfChanged } from '../json-file.js'
import { DAY } from '../time.js'
import type { SessionSkill, SkillFeedback, SkillTool } from './types.js'

/**
 * skills-uses.json: how your sessions used your skills (H14). Pacenote reads
 * the sessions' logs again and again, so each session's record is made over
 * whole each time it is read (uses.ts); the skills offered as a session
 * started, and what you said of them at its Wrap up, are kept beside them.
 * Bounded: KEEP_DAYS, and the newest KEEP of each kind.
 */
export const USES_FILE = 'skills-uses.json'

/** How long records are kept */
const KEEP_DAYS = 120
/** The most sessions, offers and feedback kept */
const KEEP = 1000

/** The skills named in a session's first message */
export interface SkillOffer {
  at: string
  tool: SkillTool
  task?: string
  skills: { name: string; version: number }[]
}

/**
 * A session's use of a skill, as kept: matched, it fit but was not named and
 * not loaded; fit, it was loaded where it fit, not named. Named (offered)
 * means it fit.
 */
export type KeptSkill = SessionSkill & {
  matched?: boolean
  fit?: true
  /** You typed /name: not loaded by the agent */
  typed?: true
}

export interface SessionUses {
  tool: SkillTool
  session: string
  startedAt: string
  lastAt: string
  task?: string
  /** Its task was closed while it ran */
  closed?: boolean
  /**
   * Which skills fit its task is kept (offered, matched or fit): one loaded
   * with none of those was loaded on work it does not fit
   */
  fits?: true
  skills: KeptSkill[]
}

export interface FeedbackRecord {
  at: string
  items: SkillFeedback[]
}

export interface UsesFile {
  version: 1
  /** By `${tool}:${session}`, or `entry:${id}` for a work entry's marker */
  offers: Record<string, SkillOffer>
  /** By `${tool}:${session}` */
  sessions: Record<string, SessionUses>
  feedback: Record<string, FeedbackRecord>
}

export const sessionKey = (tool: SkillTool, session: string) =>
  `${tool}:${session}`

const fileOf = (dataDir: string) => path.join(dataDir, USES_FILE)

const record = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, never>)
    : {}

export function readUses(dataDir: string): UsesFile {
  const file = readJson<Partial<UsesFile>>(fileOf(dataDir), {})
  return {
    version: 1,
    offers: record(file.offers),
    sessions: record(file.sessions),
    feedback: record(file.feedback),
  }
}

/** The newest KEEP of KEEP_DAYS, by when each was last */
function keepNewest<T>(
  entries: Record<string, T>,
  at: (value: T) => string,
  now: number
): Record<string, T> {
  const since = now - KEEP_DAYS * DAY
  return Object.fromEntries(
    Object.entries(entries)
      .filter(([, value]) => Date.parse(at(value)) >= since)
      .sort(([, a], [, b]) => at(b).localeCompare(at(a)))
      .slice(0, KEEP)
  )
}

/** Changes skills-uses.json under its lock, kept within its bounds */
export function changeUses(
  dataDir: string,
  change: (file: UsesFile) => void,
  now = Date.now()
): void {
  const file = fileOf(dataDir)
  withFileLock(file, () => {
    const uses = readUses(dataDir)
    change(uses)
    writeJsonIfChanged(file, {
      version: 1,
      offers: keepNewest(uses.offers, (o) => o.at, now),
      sessions: keepNewest(uses.sessions, (s) => s.lastAt, now),
      feedback: keepNewest(uses.feedback, (f) => f.at, now),
    } satisfies UsesFile)
  })
}

/** Keeps the skills named as a session started (key: sessionKey or entry:) */
export function recordOffer(
  dataDir: string,
  key: string,
  offer: SkillOffer
): void {
  if (!offer.skills.length) return
  changeUses(dataDir, (file) => {
    file.offers[key] = offer
  })
}

const NOTE_CHARS = 300
const KEEP_CHARS = 200
const KEEP_STEPS = 10

/** What you said, checked: unknown skills and empty items left out */
export function cleanFeedback(
  value: unknown,
  skills: ReadonlySet<string>
): SkillFeedback[] {
  if (!Array.isArray(value)) return []
  const items: SkillFeedback[] = []
  for (const item of value.slice(0, 20)) {
    const given = record(item) as Record<string, unknown>
    if (typeof given.skill !== 'string' || !skills.has(given.skill)) continue
    if (typeof given.helped !== 'boolean') continue
    if (items.some((each) => each.skill === given.skill)) continue
    const note =
      typeof given.note === 'string'
        ? given.note.replace(/\s+/g, ' ').trim().slice(0, NOTE_CHARS)
        : ''
    const keep = (Array.isArray(given.keep) ? given.keep : [])
      .filter((step): step is string => typeof step === 'string')
      .map((step) => step.replace(/\s+/g, ' ').trim().slice(0, KEEP_CHARS))
      .filter(Boolean)
      .slice(0, KEEP_STEPS)
    items.push({
      skill: given.skill,
      helped: given.helped,
      ...(note ? { note } : {}),
      keep,
    })
  }
  return items
}

/**
 * What you said of a session's skills; said again, it replaces it, and
 * saying nothing (no items) takes it back
 */
export function recordFeedback(
  dataDir: string,
  key: string,
  items: SkillFeedback[],
  now = new Date()
): void {
  if (!items.length && !readUses(dataDir).feedback[key]) return
  changeUses(
    dataDir,
    (file) => {
      if (items.length) file.feedback[key] = { at: now.toISOString(), items }
      else delete file.feedback[key]
    },
    now.getTime()
  )
}

/** How a session used your skills: the ones it loaded or was offered */
export function sessionSkills(
  file: UsesFile,
  tool: SkillTool,
  session: string
): SessionSkill[] {
  const kept = file.sessions[sessionKey(tool, session)]
  if (!kept) return []
  return kept.skills
    .filter((skill) => skill.invoked || skill.offered)
    .map((skill) => {
      const shown: KeptSkill = { ...skill }
      delete shown.matched
      delete shown.fit
      delete shown.typed
      return shown
    })
}

/** Sessions that used each skill since then */
export function usesSince(file: UsesFile, since: number): Map<string, number> {
  const counts = new Map<string, number>()
  for (const kept of Object.values(file.sessions)) {
    if (Date.parse(kept.lastAt) < since) continue
    for (const skill of kept.skills)
      if (skill.invoked)
        counts.set(skill.name, (counts.get(skill.name) ?? 0) + 1)
  }
  return counts
}

/** Sessions that used each skill in the last 30 days */
export const uses30 = (dataDir: string, now = Date.now()) =>
  usesSince(readUses(dataDir), now - 30 * DAY)
