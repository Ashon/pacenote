import type { Locale } from '../i18n/locale.js'
import { allTaskViews } from '../tasks/store.js'
import type { TaskView } from '../tasks/types.js'
import { DAY } from '../time.js'
import { readYou } from '../you/store.js'
import { taskArea } from '../you/task-area.js'
import { parseSkill, readSkillText, readVersion } from './files.js'
import { matchSkills } from './offer.js'
import { skillsWords } from './skills.text.js'
import { shellSteps, stepLabel, type Moment } from './steps.js'
import { readSkills, skillsView, type SkillsContext } from './store.js'
import type {
  SkillRecord,
  SkillTool,
  SkillUseRow,
  SkillUses,
  SkillView,
} from './types.js'
import { countedUses, type SkillUse } from './used.js'
import {
  changeUses,
  readUses,
  sessionKey,
  usesSince,
  type KeptSkill,
  type SessionUses,
  type UsesFile,
} from './uses-file.js'

/**
 * How your sessions used your skills (H14), read from their logs: whether
 * each loaded it, its version then, which of its steps the session did,
 * what you asked for after it ran, and whether the task closed in it. Kept
 * in skills-uses.json (uses-file.ts) with what you said of them (H15).
 *
 * Honest counts: a typed /name counts only when it is one of your skills
 * (countedUses); a Codex command that only shows a SKILL.md's path (echo, or
 * a quoted cat) can still count as loading it.
 */

/** A skill's steps: its numbered lines, else its headings */
export interface SkillStep {
  text: string
  /** The commands it names (in `code`), as session steps are labelled */
  labels: string[]
}

const NUMBERED = /^\s*\d+[.)]\s+(.+)$/
const HEADING = /^#{2,3}\s+(.+)$/

export function skillSteps(body: string): SkillStep[] {
  const lines = body.split('\n')
  let found = lines.flatMap((line) => NUMBERED.exec(line)?.[1] ?? [])
  if (!found.length)
    found = lines.flatMap((line) => HEADING.exec(line)?.[1] ?? [])
  return found.map((text) => ({
    text,
    labels: [
      ...new Set(
        [...text.matchAll(/`([^`]+)`/g)].flatMap((m) => shellSteps(m[1] ?? ''))
      ),
    ],
  }))
}

/** What you said after a skill ran, at most */
const ADDED = 5
const ADDED_CHARS = 160

/** A thing you typed, as a candidate step: no command markup, one line */
function asked(text: string): string {
  return (
    stepLabel(
      text
        .replace(/<command-[a-z]+>[\s\S]*?<\/command-[a-z]+>/g, ' ')
        .replace(/\s+/g, ' ')
    ) ?? ''
  ).slice(0, ADDED_CHARS)
}

/** Where in the timeline the skill was first loaded, or -1 */
function firstUse(timeline: readonly Moment[], name: string): number {
  return timeline.findIndex((moment) =>
    moment.kind === 'ran'
      ? moment.skills.includes(name)
      : moment.typed.includes(name)
  )
}

/** The skill's version at a time: the newest one made by then */
export function versionAt(skill: SkillRecord, at?: string): number {
  if (!at) return skill.version
  const made = skill.history
    .filter((version) => version.at <= at)
    .map((version) => version.version)
  return made.length ? Math.max(...made) : skill.version
}

export interface SessionInput {
  /** The skill's SKILL.md at a version (current when that one is not kept) */
  text: (name: string, version: number) => string | undefined
  skills: readonly SkillRecord[]
  uses: readonly SkillUse[]
  timeline?: readonly Moment[]
  offered: readonly { name: string; version: number }[]
  /** Skills that fit its task, not named to it */
  matched: readonly string[]
}

/** How one session used each of your skills it loaded, was offered or fit */
export function sessionUses(input: SessionInput): KeptSkill[] {
  const known = new Map(input.skills.map((skill) => [skill.name, skill]))
  const counted = countedUses(input.uses, new Set(known.keys())).filter((use) =>
    known.has(use.name)
  )
  const names = [
    ...new Set([
      ...counted.map((use) => use.name),
      ...input.offered.map((offer) => offer.name).filter((n) => known.has(n)),
      ...input.matched.filter((n) => known.has(n)),
    ]),
  ]
  const timeline = input.timeline ?? []
  return names.map((name): KeptSkill => {
    const skill = known.get(name)!
    const use = counted.find((each) => each.name === name)
    const offer = input.offered.find((each) => each.name === name)
    const invoked = Boolean(use)
    const version = offer?.version ?? versionAt(skill, use?.at)
    const from = invoked ? firstUse(timeline, name) : -1
    // What ran after it was loaded; the whole session when it never was
    const after = from >= 0 ? timeline.slice(from + 1) : timeline
    const ran = new Set(
      after.flatMap((moment) => (moment.kind === 'ran' ? moment.steps : []))
    )
    // Its steps only once it was loaded: offered and never loaded, it has
    // no steps to have followed
    const text = invoked ? input.text(name, version) : undefined
    const steps =
      text && timeline.length ? skillSteps(parseSkill(text).body) : []
    let followed = 0
    let total = 0
    const skipped: KeptSkill['skipped'] = []
    steps.forEach((step, index) => {
      if (!step.labels.length) return
      total += 1
      if (step.labels.some((label) => ran.has(label))) followed += 1
      else
        skipped.push({
          step: index + 1,
          label: (stepLabel(step.text.replace(/`/g, '')) ?? '').slice(0, 80),
        })
    })
    const added =
      from >= 0
        ? [
            ...new Set(
              timeline
                .slice(from + 1)
                .flatMap((moment) =>
                  moment.kind === 'you' ? asked(moment.text) || [] : []
                )
            ),
          ].slice(0, ADDED)
        : []
    return {
      name,
      ...(version ? { version } : {}),
      invoked,
      offered: Boolean(offer),
      followed,
      total,
      skipped,
      added,
      ...(!invoked && !offer ? { matched: true } : {}),
      // You typed /name each time: your choice, not the agent's
      ...(invoked &&
      counted.filter((u) => u.name === name).every((u) => u.typed)
        ? { typed: true as const }
        : {}),
      // Loaded where it fit, not named to it: the fit is kept too
      ...(invoked && !offer && input.matched.includes(name)
        ? { fit: true as const }
        : {}),
    }
  })
}

/** A session read from its tool's log, as the desktop app finds it */
export interface SeenSession {
  tool: SkillTool
  session: string
  startedAt: string
  lastAt: string
  /** Its task, when it is a task's work (tasks-work.json) */
  task?: string
  /** Its work entry's id: the marker its offer is kept by */
  entry?: string
  uses: SkillUse[]
  timeline?: Moment[]
}

/**
 * Whether a skill was installed for the tool by then: a link of its for the
 * tool (Claude Code's for opencode, which loads through it) made by then.
 * Its scope then is not kept: the one it has now is taken for it.
 */
function installedBy(skill: SkillView, tool: SkillTool, at: string): boolean {
  return skill.installs.some(
    (install) =>
      (install.tool === tool ||
        (tool === 'opencode' && install.tool === 'claude')) &&
      install.at <= at
  )
}

/** How long after a session last wrote its task's closing still counts */
const CLOSED_AFTER_MS = 30 * 60_000

/** The titles of the tasks a skill was made from */
export const madeFromTitles =
  (tasks: readonly TaskView[]) =>
  (skill: SkillView): string[] => {
    if (skill.origin.kind !== 'recap') return []
    const ids = new Set(skill.origin.tasks)
    return tasks.filter((task) => ids.has(task.id)).map((task) => task.title)
  }

/** The skills that fit a task (offer.ts), with what reads them from disk */
export function skillsFor(
  context: SkillsContext,
  task: Pick<TaskView, 'title' | 'repo' | 'source' | 'group'>,
  tool?: SkillTool,
  locale?: Locale
) {
  const tasks = allTaskViews(context.dataDir)
  return matchSkills({
    skills: skillsView(context, { found: false }).skills,
    task,
    area: taskArea(readYou(context.dataDir).areas, task)?.id,
    ...(tool ? { tool } : {}),
    madeFrom: madeFromTitles(tasks),
    ...(locale ? { locale } : {}),
  })
}

/**
 * Makes the records of the sessions read over: each one that loaded a skill
 * of yours, was offered one, or worked on a task one fits. A session not
 * read this time keeps its record.
 */
export function recordUses(
  context: SkillsContext,
  seen: readonly SeenSession[]
): void {
  const { dataDir } = context
  const skills = readSkills(dataDir).skills
  if (!skills.length) return
  const view = skillsView(context, { found: false }).skills
  const tasks = allTaskViews(dataDir)
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const areas = readYou(dataDir).areas
  const madeFrom = madeFromTitles(tasks)
  const text = (name: string, version: number) => {
    try {
      return readVersion(dataDir, name, version) ?? readSkillText(dataDir, name)
    } catch {
      return undefined
    }
  }
  const file = readUses(dataDir)
  const made: SessionUses[] = []
  for (const session of seen) {
    const key = sessionKey(session.tool, session.session)
    const offer =
      file.offers[key] ??
      (session.entry ? file.offers[`entry:${session.entry}`] : undefined)
    const task = session.task ? byId.get(session.task) : undefined
    // A task's session no skill was named to: the skills that fit it then
    const matched =
      task && !offer
        ? matchSkills({
            skills: view.filter((skill) =>
              installedBy(skill, session.tool, session.startedAt)
            ),
            task,
            area: taskArea(areas, task)?.id,
            tool: session.tool,
            madeFrom,
          }).map((skill) => skill.name)
        : []
    const used = sessionUses({
      text,
      skills,
      uses: session.uses,
      ...(session.timeline ? { timeline: session.timeline } : {}),
      offered: offer?.skills ?? [],
      matched,
    })
    if (!used.length) continue
    const closedAt = task?.closed?.at ?? task?.settledAt
    const closed =
      task !== undefined &&
      task.status !== 'open' &&
      closedAt !== undefined &&
      closedAt >= session.startedAt &&
      Date.parse(closedAt) <= Date.parse(session.lastAt) + CLOSED_AFTER_MS
    made.push({
      tool: session.tool,
      session: session.session,
      startedAt: session.startedAt,
      lastAt: session.lastAt,
      ...(session.task ? { task: session.task } : {}),
      ...(closed ? { closed } : {}),
      ...(task ? { fits: true as const } : {}),
      skills: used,
    })
  }
  if (!made.length) return
  changeUses(dataDir, (uses) => {
    for (const record of made)
      uses.sessions[sessionKey(record.tool, record.session)] = record
  })
}

/** The most uses a skill's detail lists */
const ROWS = 50

/** A skill's uses, newest first, summed up in a line (H9) */
export function skillUses(
  dataDir: string,
  name: string,
  options: { now?: number; locale?: Locale; file?: UsesFile } = {}
): SkillUses {
  const now = options.now ?? Date.now()
  const t = skillsWords(options.locale)
  const file = options.file ?? readUses(dataDir)
  const titles = new Map(
    allTaskViews(dataDir).map((task) => [task.id, task.title])
  )
  const rows: SkillUseRow[] = []
  let offeredUnused = 0
  let fitUnused = 0
  let helped = 0
  let said = 0
  const since = now - 30 * DAY
  for (const [key, session] of Object.entries(file.sessions)) {
    const skill = session.skills.find((each) => each.name === name)
    if (!skill) continue
    const recent = Date.parse(session.lastAt) >= since
    if (!skill.invoked) {
      if (recent && skill.offered) offeredUnused += 1
      if (recent && skill.matched) fitUnused += 1
      if (!skill.offered) continue
    }
    const given = file.feedback[key]
    const feedback = given?.items.find((each) => each.skill === name)
    // What you said in the last 30 days, of a session then or before
    if (feedback && given && Date.parse(given.at) >= since) {
      said += 1
      if (feedback.helped) helped += 1
    }
    const title = session.task ? titles.get(session.task) : undefined
    rows.push({
      session: { tool: session.tool, id: session.session },
      at: session.lastAt,
      ...(session.task && title ? { task: { id: session.task, title } } : {}),
      ...(skill.version ? { version: skill.version } : {}),
      invoked: skill.invoked,
      offered: skill.offered,
      followed: skill.followed,
      total: skill.total,
      ...(feedback ? { helped: feedback.helped } : {}),
      ...(feedback?.note ? { note: feedback.note } : {}),
    })
  }
  const count = usesSince(file, since).get(name) ?? 0
  const parts = [
    [t.usedTimes(count), said ? t.helped(helped, said) : undefined]
      .filter(Boolean)
      .join(', '),
    offeredUnused ? t.offeredUnused(offeredUnused) : undefined,
    fitUnused ? t.fitUnused(fitUnused) : undefined,
  ].filter(Boolean)
  return {
    summary: parts.join('; '),
    uses: rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, ROWS),
  }
}

/** For my_skills: uses in 30 days, the last use, and what you said */
export function useCounts(
  dataDir: string,
  now = Date.now()
): Map<
  string,
  { uses30: number; lastUsed?: string; helped: number; notHelped: number }
> {
  const file = readUses(dataDir)
  const counts = usesSince(file, now - 30 * DAY)
  const out = new Map<
    string,
    { uses30: number; lastUsed?: string; helped: number; notHelped: number }
  >()
  const entry = (name: string) => {
    let found = out.get(name)
    if (!found) {
      found = { uses30: counts.get(name) ?? 0, helped: 0, notHelped: 0 }
      out.set(name, found)
    }
    return found
  }
  for (const session of Object.values(file.sessions))
    for (const skill of session.skills)
      if (skill.invoked) {
        const found = entry(skill.name)
        if (!found.lastUsed || session.lastAt > found.lastUsed)
          found.lastUsed = session.lastAt
      }
  for (const feedback of Object.values(file.feedback))
    for (const item of feedback.items) {
      const found = entry(item.skill)
      if (item.helped) found.helped += 1
      else found.notHelped += 1
    }
  return out
}
