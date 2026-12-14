import type { Locale } from '../i18n/locale.js'
import type { TaskView } from '../tasks/types.js'
import { titleWords } from './repeats.js'
import { skillsWords } from './skills.text.js'
import type { OfferedSkill, SkillTool, SkillView } from './types.js'

/**
 * The skills that fit a task, named as a session for it starts (H13): in use,
 * installed for the tool it starts in, meant for the task's area or
 * repository, and about this kind of work. Pacenote names at most two in one
 * line of the session's first message; whether to load one is the tool's.
 */

/** The most skills named to a session */
export const OFFERED = 2

/** The tools a skill is installed for where the task is */
function installedFor(skill: SkillView, repo?: string): SkillTool[] {
  const tools = new Set<SkillTool>()
  for (const place of skill.places) {
    if (place.health !== 'linked' && place.health !== 'via-claude') continue
    if (
      place.place.kind === 'repo' &&
      repo &&
      place.place.repo.toLowerCase() !== repo.toLowerCase()
    )
      continue
    tools.add(place.tool)
  }
  return [...tools]
}

/** Whether the skill is meant for the task's area or repository */
function covers(skill: SkillView, area?: string, repo?: string): boolean {
  if (skill.scope.kind === 'all') return true
  if (area && skill.scope.area === area) return true
  const wanted = repo?.toLowerCase()
  return Boolean(
    wanted && skill.scope.repos.some((each) => each.toLowerCase() === wanted)
  )
}

const shared = (a: Set<string>, b: Set<string>) =>
  [...a].filter((word) => b.has(word)).length

export interface OfferInput {
  skills: readonly SkillView[]
  task: Pick<TaskView, 'title' | 'repo'>
  /** The task's area's id (taskArea) */
  area?: string
  /** Only skills installed for this tool; any tool when not given */
  tool?: SkillTool
  /** The titles of the tasks a skill was made from (its recap origin) */
  madeFrom?: (skill: SkillView) => string[]
  locale?: Locale
}

/**
 * The skills that fit a task, best first: a word of the tasks it was made
 * from counts twice, one of its name or description once; it takes two
 */
export function matchSkills(input: OfferInput): OfferedSkill[] {
  const t = skillsWords(input.locale)
  const words = titleWords(input.task.title)
  if (!words.size) return []
  const fits: { offered: OfferedSkill; score: number }[] = []
  for (const skill of input.skills) {
    if (skill.state !== 'in-use') continue
    if (!covers(skill, input.area, input.task.repo)) continue
    const tools = installedFor(skill, input.task.repo)
    if (input.tool ? !tools.includes(input.tool) : !tools.length) continue
    const made = titleWords((input.madeFrom?.(skill) ?? []).join(' '))
    const said = titleWords(
      `${skill.name.replace(/-/g, ' ')} ${skill.description}`
    )
    const fromMade = shared(words, made)
    const score = fromMade * 2 + shared(words, said)
    if (score < 2) continue
    fits.push({
      offered: {
        name: skill.name,
        description: skill.description,
        version: skill.version,
        why: fromMade ? t.madeFromLikeThis : t.fitsThisTask,
        uses30: skill.uses30,
        tools,
      },
      score,
    })
  }
  return fits
    .sort((a, b) => b.score - a.score || b.offered.uses30 - a.offered.uses30)
    .slice(0, OFFERED)
    .map((fit) => fit.offered)
}

export { skillLine, withSkillLine } from './offer-line.js'
