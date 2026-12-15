import type { Locale } from '../i18n/locale.js'
import { DAY } from '../time.js'
import type { QuietSignal, ReviewFile } from './review-file.js'
import { reviewWords } from './review.text.js'
import type {
  SkillAfter,
  SkillAfterRow,
  SkillEvidence,
  SkillFeedback,
  SkillLook,
  SkillLookKind,
  SkillMonthRow,
  SkillsMonth,
  SkillTool,
  SkillView,
} from './types.js'
import { type KeptSkill, type SessionUses, type UsesFile } from './uses-file.js'

/**
 * How your skills did, read from skills-uses.json (phase 4): the signals that
 * a skill needs a look, for the week's recap (at most two, H16); every skill's
 * month, for the monthly recap; and how a changed skill did in the two weeks
 * after its change against the two before (H17).
 *
 * Signals, each from enough sessions to say it:
 * - not-invoked: it fit sessions (named to them, or fit their task) that went
 *   without it;
 * - wrong-work: it was loaded in task sessions it does not fit;
 * - skipped: sessions on its current version skipped the same step;
 * - added: you asked for more after it ran, or kept steps at Wrap up;
 * - wider: it was loaded on work in areas outside its scope;
 * - together: it is loaded with another skill nearly every time;
 * - unused: in use, made over 30 days ago, not loaded in 30 days.
 */

/** The fewest sessions a signal is said from */
const MIN = 3
/** The weekly recap looks this far back: one week is too few sessions */
export const LOOK_DAYS = 14
const UNUSED_DAYS = 30
/** A changed skill: compared over this long on each side */
const AFTER_DAYS = 14
/** ...and shown for one more week, with how it went */
const AFTER_SHOWN_DAYS = AFTER_DAYS + 7
const LOOKS = 2
const EVIDENCE = 5

/** What tune proposes from: the kinds a change to the text can answer */
export const TUNE_KINDS: ReadonlySet<SkillLookKind> = new Set([
  'not-invoked',
  'wrong-work',
  'skipped',
  'added',
])

/** Ties go in this order */
const ORDER: SkillLookKind[] = [
  'skipped',
  'added',
  'not-invoked',
  'wrong-work',
  'unused',
  'wider',
  'together',
]

/** A session's record of one skill */
export interface Use {
  key: string
  session: SessionUses
  kept: KeptSkill
  feedback?: SkillFeedback
}

export interface ReviewInput {
  uses: UsesFile
  skills: readonly SkillView[]
  /** A task's area and title, by its id */
  areaOf: (task: string) => { id: string; name: string } | undefined
  titleOf: (task: string) => string | undefined
  locale?: Locale
}

/** Whether a session counts as one the skill fit */
const fitIn = (kept: KeptSkill) =>
  kept.offered || kept.matched === true || kept.fit === true

/** On the skill's version now (or one not known) */
const onVersion = (skill: SkillView) => (use: Use) =>
  use.kept.version === undefined || use.kept.version === skill.version

/** Each skill's uses in [from, to), newest first */
export function usesIn(
  file: UsesFile,
  from: number,
  to: number
): Map<string, Use[]> {
  const found = new Map<string, Use[]>()
  for (const [key, session] of Object.entries(file.sessions)) {
    const at = Date.parse(session.startedAt)
    if (!(at >= from && at < to)) continue
    for (const kept of session.skills) {
      const feedback = file.feedback[key]?.items.find(
        (item) => item.skill === kept.name
      )
      const list = found.get(kept.name) ?? []
      list.push({ key, session, kept, ...(feedback ? { feedback } : {}) })
      found.set(kept.name, list)
    }
  }
  for (const list of found.values())
    list.sort((a, b) => b.session.startedAt.localeCompare(a.session.startedAt))
  return found
}

/** When each skill was last loaded, in all that is kept */
export function lastLoaded(file: UsesFile): Map<string, string> {
  const last = new Map<string, string>()
  for (const session of Object.values(file.sessions))
    for (const kept of session.skills)
      if (kept.invoked && (last.get(kept.name) ?? '') < session.startedAt)
        last.set(kept.name, session.startedAt)
  return last
}

/** A signal found, before it is worded as a card */
export interface Signal {
  kind: SkillLookKind
  /** How strong: the sessions behind it */
  score: number
  /** The sessions behind it, newest first, each with its note */
  evidence: { use: Use; note: string }[]
  line: string
  next: string
  areas?: { id: string; name: string }[]
  with?: string
}

const day = (at: string | number, locale?: Locale) =>
  new Date(at).toLocaleDateString(locale === 'ko' ? 'ko-KR' : 'en-US', {
    month: 'short',
    day: 'numeric',
  })

/**
 * A skill's signals over a window, strongest first. byName: every skill's
 * uses in the same window (for together); end: the window's end (for unused).
 */
export function signalsOf(
  skill: SkillView,
  byName: ReadonlyMap<string, Use[]>,
  input: ReviewInput & { end: number; last?: string }
): Signal[] {
  const t = reviewWords(input.locale)
  const uses = byName.get(skill.name) ?? []
  const invoked = uses.filter((use) => use.kept.invoked)
  const found: Signal[] = []

  // skipped: the same step, on its version now, most sessions
  const stepped = invoked
    .filter(onVersion(skill))
    .filter((use) => use.kept.total > 0)
  const steps = new Map<number, { label: string; uses: Use[] }>()
  for (const use of stepped)
    for (const skip of use.kept.skipped) {
      const known = steps.get(skip.step) ?? { label: skip.label, uses: [] }
      known.uses.push(use)
      steps.set(skip.step, known)
    }
  for (const [step, { label, uses: skipped }] of steps)
    if (skipped.length >= MIN && skipped.length * 3 >= stepped.length * 2)
      found.push({
        kind: 'skipped',
        score: skipped.length,
        evidence: skipped.map((use) => ({
          use,
          note: t.noteSkipped(step, label),
        })),
        line: t.skipped(skipped.length, stepped.length, step, label),
        next: t.nextSkipped(step, label, skipped.length),
      })

  // added: you asked for more after it, or kept steps at Wrap up
  const current = invoked.filter(onVersion(skill))
  const asked = current.filter((use) => use.kept.added.length)
  const kept = current.filter((use) => use.feedback?.keep.length)
  const byKept = kept.length >= MIN
  if (byKept || (asked.length >= MIN && asked.length * 2 >= current.length)) {
    const keptSteps = kept.flatMap((use) => use.feedback?.keep ?? [])
    // The line and what to fix next say the same thing: steps you kept at
    // Wrap up first, as you said them; else what you asked for after it
    const behind = byKept ? kept : asked
    found.push({
      kind: 'added',
      score: behind.length,
      evidence: behind.map((use) => ({
        use,
        note: use.feedback?.keep.length
          ? t.noteKept(use.feedback.keep[0]!)
          : t.noteAdded(use.kept.added[0] ?? ''),
      })),
      line: byKept
        ? t.kept(kept.length)
        : t.added(asked.length, current.length),
      next: byKept
        ? t.nextKept(keptSteps[0]!, kept.length)
        : t.nextAdded(asked.length),
    })
  }

  // not-invoked: it fit, and the session went without it
  const fit = uses.filter((use) => fitIn(use.kept))
  const missed = fit.filter((use) => !use.kept.invoked)
  if (missed.length >= MIN && missed.length * 2 >= fit.length)
    found.push({
      kind: 'not-invoked',
      score: missed.length,
      evidence: missed.map((use) => ({ use, note: t.noteNotInvoked })),
      line: t.notInvoked(missed.length, fit.length),
      next: t.nextNotInvoked(missed.length),
    })

  // wrong-work: loaded by the agent in task sessions it does not fit, where
  // the fit was kept and found some skill of yours for the task (a load you
  // typed was your choice)
  const judged = invoked.filter(
    (use) =>
      use.session.fits &&
      !use.kept.typed &&
      use.session.skills.some((each) => fitIn(each))
  )
  const wrong = judged.filter((use) => !fitIn(use.kept))
  if (wrong.length >= MIN && wrong.length * 2 >= judged.length)
    found.push({
      kind: 'wrong-work',
      score: wrong.length,
      evidence: wrong.map((use) => ({ use, note: t.noteWrongWork })),
      line: t.wrongWork(wrong.length),
      next: t.nextWrongWork(wrong.length),
    })

  // wider: loaded on work in other areas than its own
  if (skill.scope.kind === 'area') {
    const own = skill.scope.area
    const outside = invoked.flatMap((use) => {
      const area = use.session.task ? input.areaOf(use.session.task) : undefined
      return area && area.id !== own ? [{ use, area }] : []
    })
    if (outside.length >= MIN) {
      const areas = [
        ...new Map(outside.map(({ area }) => [area.id, area])).values(),
      ]
      const names = areas.map((area) => area.name).join(', ')
      found.push({
        kind: 'wider',
        score: outside.length,
        evidence: outside.map(({ use, area }) => ({
          use,
          note: t.noteWider(area.name),
        })),
        line: t.wider(names, skill.areaName ?? own),
        next: t.nextWider(names),
        areas,
      })
    }
  }

  // together: another skill loaded in nearly every session it was
  if (invoked.length >= MIN) {
    const mine = new Set(invoked.map((use) => use.key))
    for (const [other, theirs] of byName) {
      if (other === skill.name) continue
      const loaded = theirs.filter((use) => use.kept.invoked)
      const both = loaded.filter((use) => mine.has(use.key))
      if (
        both.length >= MIN &&
        both.length * 5 >= invoked.length * 4 &&
        both.length * 5 >= loaded.length * 4
      ) {
        const shared = new Set(both.map((use) => use.key))
        found.push({
          kind: 'together',
          score: both.length,
          evidence: invoked
            .filter((use) => shared.has(use.key))
            .map((use) => ({ use, note: t.noteTogether(other) })),
          line: t.together(other, both.length),
          next: t.nextTogether(other),
          with: other,
        })
        break
      }
    }
  }

  // unused: in use a month and more, not loaded in the last 30 days
  const since = input.end - UNUSED_DAYS * DAY
  if (
    skill.state === 'in-use' &&
    Date.parse(skill.createdAt) <= since &&
    !(input.last && Date.parse(input.last) >= since)
  )
    found.push({
      kind: 'unused',
      // Below every signal sessions say, above none
      score: 1,
      evidence: [],
      line: input.last
        ? t.unusedSince(day(input.last, input.locale))
        : t.unused,
      next: t.nextUnused,
    })

  return found.sort(
    (a, b) => b.score - a.score || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)
  )
}

/** A signal you said Not now to stays quiet: until a new session says it */
function quietNow(
  signal: Signal,
  quiet: QuietSignal | undefined,
  end: number
): boolean {
  if (!quiet) return false
  // With no sessions behind it (unused), quiet for 30 days
  if (!signal.evidence.length)
    return Date.parse(quiet.at) > end - UNUSED_DAYS * DAY
  const seen = new Set(quiet.seen)
  return signal.evidence.every(({ use }) => seen.has(use.key))
}

const evidenceOf = (signal: Signal, input: ReviewInput): SkillEvidence[] =>
  signal.evidence.slice(0, EVIDENCE).map(({ use, note }) => {
    const task = use.session.task
    const title = task ? input.titleOf(task) : undefined
    return {
      session: { tool: use.session.tool, id: use.session.session },
      at: use.session.startedAt,
      ...(task && title ? { task: { id: task, title } } : {}),
      note,
    }
  })

const areaOf = (skill: SkillView) =>
  skill.scope.kind === 'area'
    ? { id: skill.scope.area, name: skill.areaName ?? skill.scope.area }
    : undefined

const offerOf = (kind: SkillLookKind): SkillLook['offer'] =>
  TUNE_KINDS.has(kind)
    ? 'tune'
    : kind === 'unused'
      ? 'rest'
      : kind === 'wider'
        ? 'scope'
        : 'none'

/** The skills of yours the week's recap looks at: in use, not drafts */
const reviewed = (skills: readonly SkillView[]) =>
  skills.filter((skill) => skill.state === 'in-use')

/**
 * The skills that need a look in a week (at most two, one signal each, the
 * strongest), from the two weeks to its end; Not now keeps one quiet
 */
export function skillLooks(
  input: ReviewInput & { week: string; end: number; review: ReviewFile }
): SkillLook[] {
  const byName = usesIn(input.uses, input.end - LOOK_DAYS * DAY, input.end)
  const last = lastLoaded(input.uses)
  const looks: { look: SkillLook; score: number; rank: number }[] = []
  for (const skill of reviewed(input.skills)) {
    const lastUsed = last.get(skill.name)
    const signal = shownSignal(input, skill, byName, lastUsed)
    if (!signal) continue
    const area = areaOf(skill)
    const tools = [
      ...new Set(skill.installs.map((install) => install.tool)),
    ] as SkillTool[]
    looks.push({
      look: {
        id: `${input.week}:${skill.name}:${signal.kind}`,
        skill: skill.name,
        version: skill.version,
        ...(area ? { area } : {}),
        kind: signal.kind,
        line: signal.line,
        evidence: evidenceOf(signal, input),
        offer: offerOf(signal.kind),
        ...(signal.areas ? { areas: signal.areas } : {}),
        ...(signal.with ? { with: signal.with } : {}),
        ...(lastUsed ? { lastUsed } : {}),
        ...(tools.length ? { tools } : {}),
      },
      score: signal.score,
      rank: ORDER.indexOf(signal.kind),
    })
  }
  return looks
    .sort((a, b) => b.score - a.score || a.rank - b.rank)
    .slice(0, LOOKS)
    .map(({ look }) => look)
}

/**
 * The signal a week shows of a skill: the strongest one not kept quiet by
 * Not now (only of the kinds asked for, when some are)
 */
export function shownSignal(
  input: ReviewInput & { end: number; review: ReviewFile },
  skill: SkillView,
  byName: ReturnType<typeof usesIn>,
  last: string | undefined,
  kinds?: ReadonlySet<SkillLookKind>
): Signal | undefined {
  return signalsOf(skill, byName, {
    ...input,
    ...(last ? { last } : {}),
  }).find(
    (each) =>
      (!kinds || kinds.has(each.kind)) &&
      !quietNow(
        each,
        input.review.quiet[`${skill.name}:${each.kind}`],
        input.end
      )
  )
}

/** The card a look id names, as the week sees it now, with its signal */
export function lookOf(
  input: ReviewInput & { end: number },
  skill: SkillView,
  kind: SkillLookKind
): Signal | undefined {
  const byName = usesIn(input.uses, input.end - LOOK_DAYS * DAY, input.end)
  const last = lastLoaded(input.uses).get(skill.name)
  return signalsOf(skill, byName, {
    ...input,
    ...(last ? { last } : {}),
  }).find((signal) => signal.kind === kind)
}

/** Splits a look or comparison id: week, skill and the rest */
export function idParts(
  id: unknown
): { week: string; skill: string; rest: string } | undefined {
  if (typeof id !== 'string' || id.length > 200) return undefined
  const match =
    /^(\d{4}-W\d{2}):([a-z0-9][a-z0-9-]{0,63}):([a-z0-9-]{1,20})$/.exec(id)
  return match
    ? { week: match[1]!, skill: match[2]!, rest: match[3]! }
    : undefined
}

/** Not now: the signal stays quiet until a new session says it */
export function quietSignal(
  review: ReviewFile,
  skill: string,
  signal: Signal,
  now: Date
): void {
  review.quiet[`${skill}:${signal.kind}`] = {
    at: now.toISOString(),
    seen: signal.evidence.map(({ use }) => use.key),
  }
}

// ---------------------------------------------------------------------------
// The month

/** Every skill of yours in a month: in use or resting, most used first */
export function skillsMonth(
  input: ReviewInput & { start: number; end: number; prevStart: number }
): SkillsMonth | undefined {
  const t = reviewWords(input.locale)
  const skills = input.skills.filter(
    (skill) => skill.state === 'in-use' || skill.state === 'resting'
  )
  if (!skills.length) return undefined
  const month = usesIn(input.uses, input.start, input.end)
  const before = usesIn(input.uses, input.prevStart, input.start)
  const last = lastLoaded(input.uses)
  const usedIn = new Set<string>()
  const couldIn = new Set<string>()
  const rows: SkillMonthRow[] = skills.map((skill) => {
    const uses = month.get(skill.name) ?? []
    const invoked = uses.filter((use) => use.kept.invoked)
    for (const use of invoked) usedIn.add(use.key)
    const missed = uses.filter((use) => fitIn(use.kept) && !use.kept.invoked)
    for (const use of missed) couldIn.add(use.key)
    const followed = invoked.reduce((n, use) => n + use.kept.followed, 0)
    const total = invoked.reduce((n, use) => n + use.kept.total, 0)
    const said = uses.filter((use) => use.feedback)
    const helped = said.filter((use) => use.feedback?.helped).length
    const lastUsed = last.get(skill.name)
    const signals =
      skill.state === 'in-use'
        ? signalsOf(skill, month, {
            ...input,
            ...(lastUsed ? { last: lastUsed } : {}),
          })
        : []
    const top = signals[0]
    const lowHelp = said.length >= MIN && helped * 2 < said.length
    const verdict: SkillMonthRow['verdict'] =
      skill.state === 'resting' || top?.kind === 'unused'
        ? 'rest'
        : (top && TUNE_KINDS.has(top.kind)) || lowHelp
          ? 'tune'
          : 'working'
    const next =
      top && (verdict !== 'working' || !TUNE_KINDS.has(top.kind))
        ? top.next
        : lowHelp
          ? t.nextHelped(helped, said.length)
          : t.nextNothing
    const area = areaOf(skill)
    return {
      skill: skill.name,
      version: skill.version,
      ...(area ? { area } : {}),
      uses: invoked.length,
      was: (before.get(skill.name) ?? []).filter((use) => use.kept.invoked)
        .length,
      steps: total ? Math.round((followed / total) * 100) : null,
      helped: [helped, said.length],
      notUsed: missed.length,
      next: skill.state === 'resting' ? t.nextNothing : next,
      verdict,
    }
  })
  for (const key of usedIn) couldIn.delete(key)
  rows.sort((a, b) => b.uses - a.uses || a.skill.localeCompare(b.skill))
  return { summary: t.monthSummary(usedIn.size, couldIn.size), rows }
}

// ---------------------------------------------------------------------------
// After a change

interface Side {
  sessions: number
  fit: number
  fitLoaded: number
  followed: number
  total: number
  added: number
  said: number
  helped: number
}

function sideOf(uses: readonly Use[]): Side {
  const side: Side = {
    sessions: 0,
    fit: 0,
    fitLoaded: 0,
    followed: 0,
    total: 0,
    added: 0,
    said: 0,
    helped: 0,
  }
  for (const { kept, feedback } of uses) {
    if (!kept.invoked && !fitIn(kept)) continue
    side.sessions += 1
    if (fitIn(kept)) {
      side.fit += 1
      if (kept.invoked) side.fitLoaded += 1
    }
    if (kept.invoked) {
      side.followed += kept.followed
      side.total += kept.total
      if (kept.added.length) side.added += 1
    }
    if (feedback) {
      side.said += 1
      if (feedback.helped) side.helped += 1
    }
  }
  return side
}

/** Better when higher (or lower, for lower), null when one side is empty */
const compare = (
  before: number | undefined,
  after: number | undefined,
  lower = false
): boolean | null =>
  before === undefined || after === undefined || before === after
    ? null
    : lower
      ? after < before
      : after > before

const ratio = (n: number, of: number) => (of ? n / of : undefined)

/**
 * The skills changed in the last three weeks (to their version now, not by
 * going back), against the two weeks before: until you keep the change
 */
export function skillAfter(
  input: ReviewInput & { week: string; end: number; review: ReviewFile }
): SkillAfter[] {
  const t = reviewWords(input.locale)
  const found: SkillAfter[] = []
  for (const skill of reviewed(input.skills)) {
    const change = skill.history.at(-1)
    if (!change || change.version !== skill.version || skill.version < 2)
      continue
    if (change.why?.startsWith('back to')) continue
    const since = Date.parse(change.at)
    if (!(since < input.end && input.end <= since + AFTER_SHOWN_DAYS * DAY))
      continue
    if (input.review.kept[`${skill.name}:${skill.version}`]) continue
    const from = skill.version - 1
    const before = sideOf(
      (
        usesIn(input.uses, since - AFTER_DAYS * DAY, since).get(skill.name) ??
        []
      ).filter(
        (use) => use.kept.version === undefined || use.kept.version <= from
      )
    )
    const after = sideOf(
      (
        usesIn(
          input.uses,
          since,
          Math.min(since + AFTER_DAYS * DAY, input.end)
        ).get(skill.name) ?? []
      ).filter(
        (use) =>
          use.kept.version === undefined || use.kept.version === skill.version
      )
    )
    const enough = before.sessions >= MIN && after.sessions >= MIN
    const percent = (side: Side) =>
      side.total ? `${Math.round((side.followed / side.total) * 100)}%` : t.none
    const rows: SkillAfterRow[] = enough
      ? [
          {
            kind: 'fit',
            before: before.fit ? t.fit(before.fitLoaded, before.fit) : t.none,
            after: after.fit ? t.fit(after.fitLoaded, after.fit) : t.none,
            better: compare(
              ratio(before.fitLoaded, before.fit),
              ratio(after.fitLoaded, after.fit)
            ),
          },
          {
            kind: 'steps',
            before: percent(before),
            after: percent(after),
            better: compare(
              ratio(before.followed, before.total),
              ratio(after.followed, after.total)
            ),
          },
          {
            kind: 'added',
            before: String(before.added),
            after: String(after.added),
            better: compare(
              ratio(before.added, before.sessions),
              ratio(after.added, after.sessions),
              true
            ),
          },
          {
            kind: 'helped',
            before: before.said
              ? t.helpedOf(before.helped, before.said)
              : t.none,
            after: after.said ? t.helpedOf(after.helped, after.said) : t.none,
            better: compare(
              ratio(before.helped, before.said),
              ratio(after.helped, after.said)
            ),
          },
        ]
      : []
    const better = rows.filter((row) => row.better === true).length
    const worse = rows.filter((row) => row.better === false).length
    found.push({
      id: `${input.week}:${skill.name}:${skill.version}`,
      skill: skill.name,
      from,
      to: skill.version,
      since: change.at,
      change: change.why ?? t.changedTo(skill.version),
      rows,
      worse: worse > better,
      enough,
      source: enough
        ? t.source(before.sessions + after.sessions, before.said + after.said)
        : t.notEnough(before.sessions, after.sessions),
    })
  }
  return found
}
