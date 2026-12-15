import { localized } from '../i18n/locale.js'
import { allTaskViews } from '../tasks/store.js'
import { readYou } from '../you/store.js'
import { SkillError } from './check.js'
import { draftFrom, draftPrompt, type DraftInput } from './draft.js'
import { parseSkill } from './files.js'
import {
  changeRepeats,
  countedTasks,
  markDifferent,
  readRepeats,
  repeatRecord,
  type RepeatRecord,
} from './repeats.js'
import { text as words } from './skills.text.js'
import { readTranscript } from './steps.js'
import { createSkill, skillsView, type SkillsContext } from './store.js'
import type { SkillDraft, SkillScope, SkillsView } from './types.js'

/**
 * What the recap's Repeated work card does (phase 2): a suggestion is named
 * to the app as <week>:<pattern>, so each change knows its week. Marking
 * work as other work and Don't ask again go by the pattern; the draft is
 * written by your AI (the desktop app runs it) and kept with the week's
 * suggestion; saving it makes a draft skill, origin recap.
 */

export const repeatKey = (week: string, pattern: string) => `${week}:${pattern}`

/** The week and the pattern a suggestion's key names */
export function repeatOf(key: unknown): { week: string; id: string } {
  const match =
    typeof key === 'string' ? /^([\w-]{1,20}):([a-f0-9]{16})$/.exec(key) : null
  if (!match) throw new SkillError(localized(words).badInput)
  return { week: match[1]!, id: match[2]! }
}

function recordOf(
  dataDir: string,
  key: unknown,
  locale?: SkillsContext['locale']
): { week: string; record: RepeatRecord } {
  const { week, id } = repeatOf(key)
  const record = repeatRecord(readRepeats(dataDir), week, id)
  if (!record) throw new SkillError(localized(words, locale).noRepeat)
  return { week, record }
}

/** The week of a suggestion, after marking a task or session as other work */
export function differentWork(
  dataDir: string,
  key: unknown,
  ref: { task: string } | { session: string },
  back: boolean
): string {
  const { week, record } = recordOf(dataDir, key)
  const known =
    'task' in ref
      ? record.tasks.some((t) => t.id === ref.task)
      : record.sessions.some((s) => s.id === ref.session)
  if (!known) throw new SkillError(localized(words).badInput)
  changeRepeats(dataDir, (file) => markDifferent(file, record.id, ref, back))
  return week
}

/** Don't ask again: the pattern is never suggested again */
export function dismissRepeat(dataDir: string, key: unknown, now = new Date()) {
  const { week, record } = recordOf(dataDir, key)
  changeRepeats(dataDir, (file) => {
    if (!file.dismissed.some((d) => d.id === record.id))
      file.dismissed.push({
        id: record.id,
        title: record.title,
        at: now.toISOString(),
      })
  })
  return week
}

/** The draft kept for a suggestion, when one was written */
export function keptDraft(
  dataDir: string,
  key: unknown
): SkillDraft | undefined {
  return recordOf(dataDir, key).record.draft
}

/** What your AI is given to draft from: the sessions still counted */
export async function draftAsk(
  context: SkillsContext,
  key: unknown
): Promise<{ week: string; input: DraftInput; prompt: string }> {
  const { week, record } = recordOf(context.dataDir, key, context.locale)
  const marks = readRepeats(context.dataDir).different[record.id]
  const tasks = countedTasks(record, marks)
  const counted = new Set(tasks.map((t) => t.id))
  const sessions: DraftInput['sessions'] = []
  for (const session of record.sessions) {
    if (!counted.has(session.task)) continue
    if (marks?.sessions.includes(session.id)) continue
    const read = await readTranscript(session.tool, session.file)
    if (read) sessions.push({ ...session, read })
  }
  if (sessions.length === 0)
    throw new SkillError(localized(words, context.locale).sessionsGone)
  // A session linked to no task stands for one only here: your AI gets its
  // session, not a task made of what you asked it
  const input: DraftInput = {
    record,
    sessions,
    tasks: tasks.filter((t) => !t.alone),
  }
  return { week, input, prompt: draftPrompt(input) }
}

/** Where a drafted skill applies at first: the repeat's area, else all */
export function draftScope(dataDir: string, record: RepeatRecord): SkillScope {
  const area = record.area
    ? readYou(dataDir).areas.find((a) => a.id === record.area!.id)
    : undefined
  if (!area) return { kind: 'all' }
  const repos = area.parts.flatMap((p) => (p.kind === 'repo' ? [p.label] : []))
  return { kind: 'area', area: area.id, repos }
}

/** People and channels named in your tasks: taken out of a draft */
export function knownNames(dataDir: string): {
  people: string[]
  channels: string[]
} {
  const people = new Set<string>()
  const channels = new Set<string>()
  for (const task of allTaskViews(dataDir)) {
    if (task.askedBy && task.askedBy !== 'you') people.add(task.askedBy)
    if (task.source.label.startsWith('#')) channels.add(task.source.label)
  }
  return { people: [...people], channels: [...channels] }
}

/** Your AI's answer, as a draft kept with the suggestion */
export function keepDraft(
  context: SkillsContext,
  key: unknown,
  ask: { week: string; input: DraftInput },
  answer: string,
  by: { by: string; switched?: SkillDraft['switched'] }
): SkillDraft {
  const { record } = recordOf(context.dataDir, key, context.locale)
  const draft = draftFrom(answer, ask.input, {
    week: ask.week,
    ...by,
    scope: draftScope(context.dataDir, record),
    at: (context.now?.() ?? new Date()).toISOString(),
    locale: context.locale,
    known: knownNames(context.dataDir),
  })
  if (!draft) throw new SkillError(localized(words, context.locale).noDraft)
  changeRepeats(context.dataDir, (file) => {
    const kept = repeatRecord(file, ask.week, record.id)
    if (kept) kept.draft = draft
  })
  return draft
}

/**
 * Saves a draft as you left it: a draft skill (linked nowhere yet), origin
 * the recap's week with its tasks and sessions; the suggestion is done
 */
export function saveRepeatDraft(
  context: SkillsContext,
  key: unknown,
  saved: { name: string; description: string; text: string; scope: SkillScope }
): SkillsView {
  const { week, record } = recordOf(context.dataDir, key, context.locale)
  const marks = readRepeats(context.dataDir).different[record.id]
  const tasks = countedTasks(record, marks).map((t) => t.id)
  // The evidence as it is now: what you marked since the draft stays out
  const origin = {
    kind: 'recap' as const,
    week,
    tasks,
    sessions: record.sessions
      .filter((s) => tasks.includes(s.task) && !marks?.sessions.includes(s.id))
      .map((s) => ({ tool: s.tool, session: s.id })),
  }
  // The file as you left it says the description (unquoted), else the field
  const parsed = parseSkill(saved.text)
  createSkill(context, {
    name: saved.name,
    description: parsed.description?.trim() || saved.description,
    text: parsed.body,
    scope: saved.scope,
    origin,
    by: 'you',
  })
  changeRepeats(context.dataDir, (file) => {
    if (!file.made.some((m) => m.id === record.id))
      file.made.push({
        id: record.id,
        skill: saved.name.trim(),
        at: (context.now?.() ?? new Date()).toISOString(),
      })
  })
  return skillsView(context)
}
