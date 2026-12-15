import { createHash } from 'node:crypto'
import path from 'node:path'
import { readJson, withFileLock, writeJsonIfChanged } from '../json-file.js'
import { STEPS } from './steps.js'
import type {
  RepeatedSession,
  RepeatedTask,
  RepeatedWork,
  RepeatLook,
  SkillDraft,
} from './types.js'

/**
 * Repeated work, for a week's recap to suggest a skill of (phase 2): over the
 * two weeks up to the week's end, three tasks or more of one kind whose
 * sessions ran alike. No AI is asked to find them; it is cheap enough to
 * count with the recap:
 * - one kind: in the same area (else the same repository), and their titles
 *   share a third of their words or more, or a word and how they are done
 *   (code, reply); words naming the place (its area, repository or folder)
 *   do not count;
 * - ran alike: the steps their sessions ran (steps.ts: the commands and tools,
 *   not reading or editing files) share two or more, and at least two fifths
 *   of the two tasks' steps together; a session's log is cut at STEPS, so
 *   when one was, half of the smaller one's steps do.
 * A session linked to no task stands for a task of its own (alone), named by
 * what you asked it first, in its repository's area, else its repository,
 * else its folder.
 * A task matching the first one on both counts goes with it; the group counts
 * if three or more do and two steps or more are shared by most of them
 * (two thirds). The largest groups first, at most two a week.
 *
 * What you said about them is kept in skills-repeats.json: the patterns you
 * do not want asked again, the ones you made a skill of, the tasks and
 * sessions you marked as other work, and each week's suggestions with the
 * draft written for one, so a week looked at again shows what it did.
 */

export const REPEATS_FILE = 'skills-repeats.json'
/** Looked for over this many days up to the week's end */
export const REPEAT_DAYS = 14
/** At least this many tasks of one kind */
export const REPEAT_TIMES = 3
/** At most this many suggestions a week */
export const REPEATS_A_WEEK = 2

/** A task with its sessions, as repeats are looked for in */
export interface RepeatInput {
  id: string
  title: string
  at: string
  outcome?: string
  action?: string
  area?: { id: string; name: string }
  repo?: string
  /** A session linked to no task: where it ran, when it has no repository */
  folder?: string
  /** Not a task: a session linked to none (its id session:<tool>:<id>) */
  alone?: true
  sessions: {
    tool: 'claude' | 'codex'
    id: string
    file: string
    title: string
    at: string
    minutes?: number
    steps: string[]
  }[]
}

/** A suggestion as kept: which tasks and sessions, and the draft if any */
export interface RepeatRecord {
  id: string
  title: string
  area?: { id: string; name: string }
  repo?: string
  shared: string[]
  tasks: {
    id: string
    title: string
    at: string
    outcome?: string
    alone?: true
  }[]
  sessions: (RepeatInput['sessions'][number] & { task: string })[]
  draft?: SkillDraft
}

export interface RepeatsFile {
  version: 1
  /** Each week's suggestions, by its key, and what it looked at */
  weeks: Record<
    string,
    { at: string; items: RepeatRecord[]; look?: RepeatLook }
  >
  /** Don't ask again */
  dismissed: { id: string; title: string; at: string }[]
  /** Made a skill of */
  made: { id: string; skill: string; at: string }[]
  /** Marked as other work, by pattern: task ids and session ids */
  different: Record<string, { tasks: string[]; sessions: string[] }>
}

export function readRepeats(dataDir: string): RepeatsFile {
  const file = readJson<Partial<RepeatsFile>>(
    path.join(dataDir, REPEATS_FILE),
    {}
  )
  const object = (value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
  return {
    version: 1,
    weeks: object(file.weeks) ? file.weeks! : {},
    dismissed: Array.isArray(file.dismissed) ? file.dismissed : [],
    made: Array.isArray(file.made) ? file.made : [],
    different: object(file.different) ? file.different! : {},
  }
}

/** The weeks kept: a quarter's worth */
const WEEKS_KEPT = 13
/** The most patterns kept as dismissed, and as made */
const MARKS_KEPT = 500

export function changeRepeats<T>(
  dataDir: string,
  change: (file: RepeatsFile) => T
): T {
  const file = path.join(dataDir, REPEATS_FILE)
  return withFileLock(file, () => {
    const repeats = readRepeats(dataDir)
    const result = change(repeats)
    const weeks = Object.keys(repeats.weeks).sort().slice(-WEEKS_KEPT)
    // Marks only for patterns a kept week still suggests, none left empty;
    // Don't ask again and made stay (the newest MARKS_KEPT), so a pattern
    // is never suggested again
    const shown = new Set(
      weeks.flatMap((w) => repeats.weeks[w]?.items.map((r) => r.id) ?? [])
    )
    writeJsonIfChanged(file, {
      ...repeats,
      weeks: Object.fromEntries(weeks.map((w) => [w, repeats.weeks[w]])),
      dismissed: repeats.dismissed.slice(-MARKS_KEPT),
      made: repeats.made.slice(-MARKS_KEPT),
      different: Object.fromEntries(
        Object.entries(repeats.different).filter(
          ([id, marks]) =>
            shown.has(id) && (marks.tasks.length || marks.sessions.length)
        )
      ),
    })
    return result
  })
}

/** Words in a title, lower-case; a Korean word also without its ending */
export function titleWords(title: string): Set<string> {
  const words = new Set<string>()
  for (const word of title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    // Numbers and versions (v1, 2) differ each time: not what the work is
    if (/\d/.test(word) || STOP.has(word)) continue
    if (word.length < 2 && !/\p{Script=Hangul}/u.test(word)) continue
    words.add(word.replace(KOREAN_ENDING, '') || word)
  }
  return words
}

const STOP = new Set(
  'a an and the to of for in on at by with from into is it its this that up out as or be do'.split(
    ' '
  )
)
/** Endings of Korean words: 을 를 이 가 은 는 에 의 도 로 과 와 에서 으로 */
const KOREAN_ENDING = /(에서|으로|을|를|이|가|은|는|에|의|도|로|과|와)$/u

const overlap = (a: Set<string>, b: Set<string>) => {
  let both = 0
  for (const x of a) if (b.has(x)) both++
  const either = a.size + b.size - both
  return { both, share: either ? both / either : 0 }
}

/** Steps a task's sessions ran, all of them */
const stepsOf = (task: RepeatInput) =>
  once(stepSets, task, () => new Set(task.sessions.flatMap((s) => s.steps)))

/** Each task's words and steps, and each list's groups, counted once */
const stepSets = new WeakMap<RepeatInput, Set<string>>()
const wordSets = new WeakMap<RepeatInput, Set<string>>()
const groupLists = new WeakMap<
  readonly RepeatInput[],
  { members: RepeatInput[]; shared: string[] }[]
>()
function once<K extends object, V>(
  kept: WeakMap<K, V>,
  key: K,
  count: () => V
): V {
  let value = kept.get(key)
  if (value === undefined) kept.set(key, (value = count()))
  return value
}

/** Where a task's work is: its area, else its repository, else its folder */
const placeOf = (t: RepeatInput) =>
  t.area?.id ??
  (t.repo ? `repo:${t.repo}` : t.folder ? `dir:${t.folder}` : undefined)

/**
 * A title's words but the ones naming where the work is (its area, its
 * repository, its folder): "payments/docs" and "payments/ui" in the
 * payments repository are not one kind of work by that word
 */
function kindWords(task: RepeatInput): Set<string> {
  return once(wordSets, task, () => countKindWords(task))
}

function countKindWords(task: RepeatInput): Set<string> {
  const where = titleWords(
    [
      task.area?.name,
      task.repo?.replace('/', ' '),
      task.folder && path.basename(task.folder),
    ]
      .filter(Boolean)
      .join(' ')
  )
  // ...written as one word too: dungeon-party as DungeonParty
  for (const name of [
    task.repo?.split('/').pop(),
    task.folder && path.basename(task.folder),
  ])
    if (name) where.add(name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))
  const words = titleWords(task.title)
  for (const word of where) words.delete(word)
  return words
}

function oneKind(a: RepeatInput, b: RepeatInput): boolean {
  const place = placeOf
  if (!place(a) || place(a) !== place(b)) return false
  const words = overlap(kindWords(a), kindWords(b))
  return (
    words.share >= 1 / 3 ||
    (words.both >= 1 && !!a.action && a.action === b.action)
  )
}

/** A session's steps were cut at the most a log keeps */
const cut = (task: RepeatInput) =>
  task.sessions.some((s) => s.steps.length >= STEPS)

function ranAlike(a: RepeatInput, b: RepeatInput): boolean {
  const [sa, sb] = [stepsOf(a), stepsOf(b)]
  const steps = overlap(sa, sb)
  if (steps.both < 2) return false
  if (steps.share >= 0.4) return true
  // Cut logs make the steps together look many: what both ran is measured
  // against the smaller one then
  return (cut(a) || cut(b)) && steps.both / Math.min(sa.size, sb.size) >= 0.5
}

/** Steps most of the tasks ran, in the order the first one ran them */
function sharedSteps(tasks: RepeatInput[]): string[] {
  const need = Math.ceil((tasks.length * 2) / 3)
  const sets = tasks.map(stepsOf)
  const order = tasks.flatMap((t) => t.sessions.flatMap((s) => s.steps))
  return [...new Set(order)].filter(
    (step) => sets.filter((set) => set.has(step)).length >= need
  )
}

/** The words most of the titles share, in the first title's order */
function sharedTitle(tasks: RepeatInput[]): string {
  const need = Math.ceil((tasks.length * 2) / 3)
  const sets = tasks.map((t) => titleWords(t.title))
  const first = tasks[0]?.title ?? ''
  const kept = (first.match(/[\p{L}\p{N}#./-]+/gu) ?? []).filter((word) => {
    const key = [...titleWords(word)][0]
    return key && sets.filter((set) => set.has(key)).length >= need
  })
  return kept.length >= 2 ? kept.join(' ') : first
}

/** The pattern's key: its place, its steps and its words, not its tasks */
export function patternId(
  place: string,
  shared: string[],
  title: string
): string {
  const words = [...titleWords(title)].sort().slice(0, 3)
  const steps = [...shared].sort().slice(0, 4)
  return createHash('sha256')
    .update(JSON.stringify([place, steps, words]))
    .digest('hex')
    .slice(0, 16)
}

/** Each task with the ones like it, as a group starting from it */
function groupsOf(tasks: readonly RepeatInput[]) {
  return once(groupLists, tasks, () => countGroups(tasks))
}

function countGroups(tasks: readonly RepeatInput[]) {
  const withSessions = tasks
    .filter((t) => t.sessions.some((s) => s.steps.length > 0))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  return withSessions.map((seed) => {
    const members = [
      seed,
      ...withSessions.filter(
        (t) => t !== seed && oneKind(seed, t) && ranAlike(seed, t)
      ),
    ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    return { members, shared: sharedSteps(members) }
  })
}

/**
 * What a look went over and how near it came, for a week that shows none:
 * found is what it suggests, skipped what was alike but dismissed or made
 */
export function repeatLook(
  tasks: readonly RepeatInput[],
  found: number,
  skipped: boolean,
  now: Date
): RepeatLook {
  const linked = tasks.filter((t) => !t.alone)
  const closest = Math.max(
    0,
    ...groupsOf(tasks)
      .filter((c) => c.shared.length >= 2)
      .map((c) => c.members.length)
  )
  const looked = tasks.filter((t) =>
    t.sessions.some((s) => s.steps.length > 0)
  ).length
  return {
    days: REPEAT_DAYS,
    tasks: linked.length,
    sessions: linked.reduce((n, t) => n + t.sessions.length, 0),
    alone: tasks.length - linked.length,
    closest,
    needed: REPEAT_TIMES,
    ...(found
      ? {}
      : {
          why:
            closest >= REPEAT_TIMES && skipped
              ? 'skipped'
              : looked < REPEAT_TIMES
                ? 'few'
                : 'unlike',
        }),
    at: now.toISOString(),
  }
}

/**
 * The repeats among tasks, largest first, leaving out the patterns you do
 * not want asked again or made a skill of
 */
export function findRepeats(
  tasks: readonly RepeatInput[],
  skip: { patterns: ReadonlySet<string> },
  most = REPEATS_A_WEEK
): RepeatRecord[] {
  const groups: RepeatRecord[] = []
  const candidates = groupsOf(tasks)
    .filter((c) => c.members.length >= REPEAT_TIMES && c.shared.length >= 2)
    .sort(
      (a, b) =>
        b.members.length - a.members.length || b.shared.length - a.shared.length
    )
  const used = new Set<string>()
  for (const { members, shared } of candidates) {
    if (groups.length >= most) break
    if (members.some((m) => used.has(m.id))) continue
    const first = members[0]!
    const place = placeOf(first)!
    const title = sharedTitle(members)
    const id = patternId(place, shared, title)
    if (skip.patterns.has(id)) continue
    for (const m of members) used.add(m.id)
    groups.push({
      id,
      title,
      ...(first.area ? { area: first.area } : {}),
      ...(first.repo ? { repo: first.repo } : {}),
      shared,
      tasks: members.map(({ id, title, at, outcome, alone }) => ({
        id,
        title,
        at,
        ...(outcome ? { outcome } : {}),
        ...(alone ? { alone } : {}),
      })),
      sessions: members.flatMap((m) =>
        m.sessions.map((s) => ({ ...s, task: m.id }))
      ),
    })
  }
  return groups
}

/** What the recap shows of a suggestion, with what you marked */
export function repeatedWork(
  record: RepeatRecord,
  marks: { tasks: string[]; sessions: string[] } | undefined
): RepeatedWork {
  const different = {
    tasks: new Set(marks?.tasks ?? []),
    sessions: new Set(marks?.sessions ?? []),
  }
  const shared = new Set(record.shared)
  const tasks: RepeatedTask[] = record.tasks.map((task) => ({
    ...task,
    different: different.tasks.has(task.id),
    ...(task.alone ? { alone: task.alone } : {}),
    sessions: record.sessions
      .filter((s) => s.task === task.id)
      .map((s): RepeatedSession => ({
        tool: s.tool,
        id: s.id,
        title: s.title,
        at: s.at,
        ...(s.minutes !== undefined ? { minutes: s.minutes } : {}),
        different: different.sessions.has(s.id),
        steps: s.steps.map((label) => ({ label, shared: shared.has(label) })),
      })),
  }))
  return {
    id: record.id,
    title: record.title,
    ...(record.area ? { area: record.area } : {}),
    times: countedTasks(record, marks).length,
    days: REPEAT_DAYS,
    steps: record.shared.join(' → '),
    tasks,
  }
}

/**
 * The tasks still counted: not marked as other work, with a session not
 * marked so either
 */
export function countedTasks(
  record: RepeatRecord,
  marks: { tasks: string[]; sessions: string[] } | undefined
): RepeatRecord['tasks'] {
  return record.tasks.filter(
    (task) =>
      !marks?.tasks.includes(task.id) &&
      record.sessions.some(
        (s) => s.task === task.id && !marks?.sessions.includes(s.id)
      )
  )
}

/** The suggestions to show: still three tasks or more, not dismissed */
export function shownRepeats(file: RepeatsFile, week: string): RepeatedWork[] {
  const gone = new Set([
    ...file.dismissed.map((d) => d.id),
    ...file.made.map((m) => m.id),
  ])
  return (file.weeks[week]?.items ?? [])
    .filter((record) => !gone.has(record.id))
    .filter(
      (record) =>
        countedTasks(record, file.different[record.id]).length >= REPEAT_TIMES
    )
    .map((record) => ({
      ...repeatedWork(record, file.different[record.id]),
      // The app names it by week and pattern (suggest.ts repeatKey)
      id: `${week}:${record.id}`,
    }))
}

/**
 * Keeps a week's suggestions: found again while the week goes on (a draft
 * already written stays with its pattern), as found once it is over. Looked
 * at again (again: its write-up written again), a week over keeps what it
 * suggested and takes what is new to it while it shows fewer than the most
 * a week shows (topUp).
 */
export function keepWeek(
  file: RepeatsFile,
  week: string,
  found: RepeatRecord[],
  current: boolean,
  now: Date,
  look?: RepeatLook,
  again = false
): void {
  const before = file.weeks[week]
  if (before && !current && !again) return
  const drafts = new Map(
    (before?.items ?? []).flatMap((r) => (r.draft ? [[r.id, r.draft]] : []))
  )
  const items =
    before && !current
      ? topUp(file, before.items, found)
      : found.map((record) => {
          const draft = drafts.get(record.id)
          return draft ? { ...record, draft } : record
        })
  file.weeks[week] = {
    at: now.toISOString(),
    items,
    ...(look ? { look } : {}),
  }
}

/**
 * A week over looked at again: what it suggested stays (drafts with it,
 * and what you said of it), and what is new comes while it shows fewer
 * than a week's most (the ones you dismissed or made a skill of, or marked
 * down to fewer than three, show no more)
 */
function topUp(
  file: RepeatsFile,
  before: RepeatRecord[],
  found: RepeatRecord[]
): RepeatRecord[] {
  const gone = skippedPatterns(file)
  const showing = (record: RepeatRecord) =>
    !gone.has(record.id) &&
    countedTasks(record, file.different[record.id]).length >= REPEAT_TIMES
  const items = [...before]
  let shown = items.filter(showing).length
  for (const record of found) {
    if (shown >= REPEATS_A_WEEK) break
    if (items.some((r) => r.id === record.id)) continue
    items.push(record)
    shown++
  }
  return items
}

/** The patterns not to suggest again */
export function skippedPatterns(file: RepeatsFile): Set<string> {
  return new Set([
    ...file.dismissed.map((d) => d.id),
    ...file.made.map((m) => m.id),
  ])
}

/** A suggestion kept for a week, by its id */
export function repeatRecord(
  file: RepeatsFile,
  week: string,
  id: string
): RepeatRecord | undefined {
  return file.weeks[week]?.items.find((r) => r.id === id)
}

/**
 * Marks a task or session as other work, or takes the mark back, for the
 * pattern and from now on
 */
export function markDifferent(
  file: RepeatsFile,
  id: string,
  ref: { task: string } | { session: string },
  back: boolean
): void {
  const marks = (file.different[id] ??= { tasks: [], sessions: [] })
  const [list, value] =
    'task' in ref ? [marks.tasks, ref.task] : [marks.sessions, ref.session]
  const at = list.indexOf(value)
  if (back && at >= 0) list.splice(at, 1)
  if (!back && at < 0) list.push(value)
  if (!marks.tasks.length && !marks.sessions.length) delete file.different[id]
}
