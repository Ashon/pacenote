import path from 'node:path'
import { readJson, withFileLock, writeJsonIfChanged } from '../json-file.js'
import { DAY } from '../time.js'
import { lf, readSkillText } from './files.js'
import type { SkillTune } from './types.js'

/**
 * skills-review.json: what the recap's review of your skills keeps (phase 4):
 * the signals you said Not now to, with the sessions behind them then (one
 * stays quiet until a new session says it again); the change your AI
 * proposed for each skill, for the version it changes; and the comparisons
 * you kept a change after.
 */
export const REVIEW_FILE = 'skills-review.json'

/** How long a Not now is kept, and a tune not taken */
const KEEP_DAYS = 120

export interface QuietSignal {
  at: string
  /** The sessions behind it then (sessionKey) */
  seen: string[]
}

export interface KeptTune {
  /** The week whose recap it was proposed from */
  week: string
  tune: SkillTune
}

export interface ReviewFile {
  version: 1
  /** By `${skill}:${kind}` */
  quiet: Record<string, QuietSignal>
  /** By skill */
  tunes: Record<string, KeptTune>
  /** By `${skill}:${to}`: when you kept the change */
  kept: Record<string, string>
}

const fileOf = (dataDir: string) => path.join(dataDir, REVIEW_FILE)

const record = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, never>)
    : {}

const str = (v: unknown): v is string => typeof v === 'string'
const day = (v: unknown): v is string => str(v) && !Number.isNaN(Date.parse(v))

/** Only entries of the shape kept: a hand-edited or old file can't break it */
function only<T>(
  value: unknown,
  ok: (entry: Record<string, unknown>) => boolean
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record(value)).filter(
      ([, entry]) => entry && typeof entry === 'object' && ok(entry)
    )
  ) as Record<string, T>
}

const quietOk = (q: Record<string, unknown>) =>
  day(q.at) && Array.isArray(q.seen) && q.seen.every(str)

const lineOk = (l: unknown) => {
  const line = record(l) as Record<string, unknown>
  return Number.isInteger(line.line) && str(line.from)
}
const KINDS = ['person', 'channel', 'host', 'url', 'email', 'token']
const takenOk = (t: unknown) => {
  const item = record(t) as Record<string, unknown>
  return (
    str(item.text) &&
    KINDS.includes(item.kind as string) &&
    Number.isInteger(item.line) &&
    str(item.placeholder)
  )
}

const tuneOk = (k: Record<string, unknown>) => {
  const tune = record(k.tune) as Record<string, unknown>
  return (
    str(k.week) &&
    str(tune.skill) &&
    Number.isInteger(tune.from) &&
    str(tune.was) &&
    str(tune.text) &&
    str(tune.by) &&
    str(tune.why) &&
    day(tune.at) &&
    Array.isArray(tune.lines) &&
    tune.lines.every(lineOk) &&
    Array.isArray(tune.takenOut) &&
    tune.takenOut.every(takenOk)
  )
}

/**
 * Whether a proposed change is still for the skill as it is: its version,
 * and its SKILL.md as it was proposed for (not changed out of Pacenote)
 */
export function tuneApplies(
  dataDir: string,
  skill: { name: string; version: number },
  tune: Pick<SkillTune, 'from' | 'was'>
): boolean {
  if (tune.from !== skill.version) return false
  try {
    return lf(readSkillText(dataDir, skill.name)) === lf(tune.was)
  } catch {
    return false
  }
}

export function readReview(dataDir: string): ReviewFile {
  const file = readJson<Partial<ReviewFile>>(fileOf(dataDir), {})
  return {
    version: 1,
    quiet: only(file.quiet, quietOk),
    tunes: only(file.tunes, tuneOk),
    kept: Object.fromEntries(
      Object.entries(record(file.kept)).filter(([, at]) => day(at))
    ),
  }
}

/** Changes skills-review.json under its lock, old entries let go */
export function changeReview<T>(
  dataDir: string,
  change: (file: ReviewFile) => T,
  now = Date.now()
): T {
  const file = fileOf(dataDir)
  return withFileLock(file, () => {
    const review = readReview(dataDir)
    const result = change(review)
    const since = now - KEEP_DAYS * DAY
    const recent = <V>(entries: Record<string, V>, at: (v: V) => string) =>
      Object.fromEntries(
        Object.entries(entries).filter(([, v]) => Date.parse(at(v)) >= since)
      )
    writeJsonIfChanged(file, {
      version: 1,
      quiet: recent(review.quiet, (q) => q.at),
      tunes: recent(review.tunes, (t) => t.tune.at),
      kept: recent(review.kept, (at) => at),
    } satisfies ReviewFile)
    return result
  })
}
