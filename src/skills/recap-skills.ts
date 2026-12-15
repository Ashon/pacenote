import { allTaskViews } from '../tasks/store.js'
import { DAY } from '../time.js'
import { periodKey, periodRange } from '../you/recap.js'
import { readYou } from '../you/store.js'
import { taskArea } from '../you/task-area.js'
import type { RecapView } from '../you/types.js'
import { SkillError } from './check.js'
import { changeReview, readReview } from './review-file.js'
import { reviewWords } from './review.text.js'
import {
  LOOK_DAYS,
  TUNE_KINDS,
  idParts,
  lookOf,
  lastLoaded,
  quietSignal,
  shownSignal,
  usesIn,
  skillAfter,
  skillLooks,
  skillsMonth,
  type ReviewInput,
} from './review.js'
import { skillsView, type SkillsContext } from './store.js'
import { tuneEvidence, tunedSkill } from './tune.js'
import type { SkillLookKind } from './types.js'
import { readUses } from './uses-file.js'

/**
 * The review of your skills in the recap (phase 4): what the week's recap
 * and the month's say of them, read from the data folder, and what Not now,
 * Keep and a tune's why need.
 */

/** What review.ts reads, from the data folder */
export function reviewInput(context: SkillsContext): ReviewInput {
  const { dataDir } = context
  const tasks = new Map(allTaskViews(dataDir).map((task) => [task.id, task]))
  const areas = readYou(dataDir).areas
  return {
    uses: readUses(dataDir),
    skills: skillsView(context, { found: false }).skills,
    areaOf: (id) => {
      const task = tasks.get(id)
      return task ? taskArea(areas, task) : undefined
    },
    titleOf: (id) => tasks.get(id)?.title,
    ...(context.locale ? { locale: context.locale } : {}),
  }
}

const nowOf = (context: SkillsContext) =>
  (context.now?.() ?? new Date()).getTime()

/** The end a week's or month's review looks up to: its end, or now */
const endOf = (context: SkillsContext, end: string) =>
  Math.min(Date.parse(end), nowOf(context))

/**
 * The recap's fields on your skills: a week's looks and comparisons, a
 * month's table; none when you keep no skills
 */
export function recapSkills(
  context: SkillsContext,
  view: Pick<RecapView, 'period' | 'key' | 'start' | 'end'>
): Pick<RecapView, 'skillLooks' | 'skillAfter' | 'skillsMonth'> {
  const input = reviewInput(context)
  if (!input.skills.length) return {}
  if (view.period === 'week') {
    const review = readReview(context.dataDir)
    const end = endOf(context, view.end)
    const looks = skillLooks({ ...input, week: view.key, end, review })
    const after = skillAfter({ ...input, week: view.key, end, review })
    return {
      ...(looks.length ? { skillLooks: looks } : {}),
      ...(after.length ? { skillAfter: after } : {}),
    }
  }
  if (view.period === 'month') {
    const start = new Date(view.start)
    const prevStart = new Date(start.getFullYear(), start.getMonth() - 1, 1)
    const month = skillsMonth({
      ...input,
      start: start.getTime(),
      end: endOf(context, view.end),
      prevStart: prevStart.getTime(),
    })
    return month ? { skillsMonth: month } : {}
  }
  return {}
}

/** A look's or comparison's id, checked: its week, its skill */
function weekOf(context: SkillsContext, id: unknown) {
  const parts = idParts(id)
  const range = parts && periodRange('week', parts.week)
  if (!parts || !range)
    throw new SkillError(reviewWords(context.locale).notALook)
  return { ...parts, end: endOf(context, range.end.toISOString()) }
}

/** Not now: the look's signal stays quiet until a new session says it */
export function notNow(context: SkillsContext, id: unknown): string {
  const { week, skill, rest, end } = weekOf(context, id)
  const input = reviewInput(context)
  const view = input.skills.find((s) => s.name === skill)
  const signal = view && lookOf({ ...input, end }, view, rest as SkillLookKind)
  if (!signal) throw new SkillError(reviewWords(context.locale).notALook)
  changeReview(context.dataDir, (file) =>
    quietSignal(file, skill, signal, new Date(nowOf(context)))
  )
  return week
}

/** Keep: the change stays, its comparison is not shown again */
export function keepChange(context: SkillsContext, id: unknown): string {
  const { week, skill, rest } = weekOf(context, id)
  const to = /^[1-9]\d{0,5}$/.test(rest) ? Number(rest) : NaN
  if (!Number.isInteger(to) || tunedSkill(context, skill).version !== to)
    throw new SkillError(reviewWords(context.locale).notALook)
  changeReview(context.dataDir, (file) => {
    file.kept[`${skill}:${to}`] = new Date(nowOf(context)).toISOString()
  })
  return week
}

/**
 * Why a tune is asked for, in a line: the signal the week's recap shows of
 * the skill (one you said Not now to is not), else the sessions it is from;
 * and the week it is kept for: the one its card is on, else this one
 */
export function tuneWhy(
  context: SkillsContext,
  name: string,
  asked?: unknown
): { week: string; why: string } {
  const t = reviewWords(context.locale)
  const week =
    typeof asked === 'string' && periodRange('week', asked)
      ? asked
      : periodKey('week', new Date(nowOf(context)))
  const range = periodRange('week', week)
  if (!range) throw new SkillError(t.notALook)
  const now = endOf(context, range.end.toISOString())
  const input = reviewInput(context)
  const skill = input.skills.find((s) => s.name === name)
  if (!skill) throw new SkillError(t.notALook)
  const day = (at: number | string) =>
    new Date(at).toLocaleDateString(
      context.locale === 'ko' ? 'ko-KR' : 'en-US',
      { month: 'short', day: 'numeric' }
    )
  const byName = usesIn(input.uses, now - LOOK_DAYS * DAY, now)
  const signal = shownSignal(
    { ...input, end: now, review: readReview(context.dataDir) },
    skill,
    byName,
    lastLoaded(input.uses).get(skill.name),
    TUNE_KINDS
  )
  if (signal) return { week, why: t.tuneWhy(day(now), signal.line) }
  const evidence = tuneEvidence(input.uses, skill, now)
  const first = evidence.at(-1)?.session.startedAt
  return {
    week,
    why: first ? t.tuneFrom(evidence.length, day(first)) : t.noEvidence,
  }
}
