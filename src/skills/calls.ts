import { localized } from '../i18n/locale.js'
import type { Switch } from '../tasks/own-ai.js'
import type { RecapView } from '../you/types.js'
import { check, skillErrorWords } from './check.js'
import { text } from './skills.text.js'
import {
  dismissRepeat,
  differentWork,
  draftAsk,
  keepDraft,
  keptDraft,
  saveRepeatDraft,
} from './suggest.js'
import {
  createSkill,
  editSkill,
  importSkill,
  installSkill,
  repairSkill,
  revertSkill,
  setSkillState,
  skillDetail,
  skillsView,
  uninstallSkill,
  type SkillsContext,
} from './store.js'

/**
 * What the window may ask of the skills, by channel: each checks what it was
 * sent before anything is read or written, and answers the view (or one
 * skill's detail), or { error } worded for the app, never a raw message
 */
export type SkillCall = (...args: unknown[]) => unknown

/** What the recap's Repeated work card needs of the desktop app */
export interface RepeatDeps {
  /** The week's recap counted again, with its repeated work */
  recapNow: (week: string) => Promise<RecapView | null>
  /**
   * Your AI's answer to a prompt, by the CLI that does Pacenote's own work
   * (falling back as it does), or why it could not
   */
  write: (
    prompt: string
  ) => Promise<
    { answer: string; by: string; switched?: Switch } | { error: string }
  >
}

export function skillCalls(
  contextOf: () => SkillsContext,
  log?: (error: unknown) => void,
  repeats?: RepeatDeps
): Record<string, SkillCall> {
  const answer =
    (run: (context: SkillsContext, ...args: unknown[]) => unknown) =>
    (...args: unknown[]) => {
      const context = contextOf()
      const failed = (error: unknown) => {
        log?.(error)
        return {
          error: skillErrorWords(error, context.locale, context.home),
        }
      }
      try {
        const result = run(context, ...args)
        return result instanceof Promise ? result.catch(failed) : result
      } catch (error) {
        return failed(error)
      }
    }
  const view = (context: SkillsContext) => skillsView(context)
  const detail = (context: SkillsContext, name: string) =>
    skillDetail(context, name)
  return {
    'pacenote:skills:list': answer(view),
    'pacenote:skills:get': answer((c, name) =>
      detail(c, check.name(name, c.locale))
    ),
    'pacenote:skills:create': answer((c, draft) => {
      const d = (draft ?? {}) as Record<string, unknown>
      createSkill(c, {
        name: check.name(d.name, c.locale),
        description: check.line(d.description, c.locale),
        text: check.text(d.text, c.locale),
        scope: check.scope(d.scope, c.locale),
      })
      return view(c)
    }),
    'pacenote:skills:install': answer((c, name, tool, place) => {
      installSkill(
        c,
        check.name(name, c.locale),
        check.tool(tool, c.locale),
        check.place(place, c.locale)
      )
      return view(c)
    }),
    'pacenote:skills:uninstall': answer((c, name, tool, place) => {
      uninstallSkill(
        c,
        check.name(name, c.locale),
        check.tool(tool, c.locale),
        check.place(place, c.locale)
      )
      return view(c)
    }),
    'pacenote:skills:set-state': answer((c, name, state, why) => {
      setSkillState(
        c,
        check.name(name, c.locale),
        check.state(state, c.locale),
        why === undefined ? undefined : check.line(why, c.locale)
      )
      return view(c)
    }),
    'pacenote:skills:edit': answer((c, name, text) => {
      const skill = check.name(name, c.locale)
      editSkill(c, skill, check.text(text, c.locale))
      return detail(c, skill)
    }),
    'pacenote:skills:revert': answer((c, name, version) => {
      const skill = check.name(name, c.locale)
      revertSkill(c, skill, check.version(version, c.locale))
      return detail(c, skill)
    }),
    'pacenote:skills:import': answer((c, from) => {
      importSkill(c, check.path(from, c.locale))
      return view(c)
    }),
    'pacenote:skills:repair': answer((c, name) => {
      repairSkill(c, check.name(name, c.locale))
      return view(c)
    }),
    ...(repeats ? repeatCalls(answer, repeats) : {}),
  }
}

/** The Repeated work card's calls (suggest.ts) */
function repeatCalls(
  answer: (
    run: (context: SkillsContext, ...args: unknown[]) => unknown
  ) => SkillCall,
  { recapNow, write }: RepeatDeps
): Record<string, SkillCall> {
  /** The recap again, or the error when it can't be counted */
  const recap = async (c: SkillsContext, week: string) =>
    (await recapNow(week)) ?? { error: localized(text, c.locale).noRepeat }
  return {
    'pacenote:skills:different-work': answer((c, key, ref, back) =>
      recap(
        c,
        differentWork(
          c.dataDir,
          key,
          check.ref(ref, c.locale),
          check.flag(back, c.locale)
        )
      )
    ),
    'pacenote:skills:dismiss': answer((c, key) =>
      recap(c, dismissRepeat(c.dataDir, key))
    ),
    'pacenote:skills:draft': answer(async (c, key, again) => {
      if (!check.flag(again, c.locale)) {
        const kept = keptDraft(c.dataDir, key)
        if (kept) return kept
      }
      const ask = await draftAsk(c, key)
      const wrote = await write(ask.prompt)
      if ('error' in wrote) return wrote
      return keepDraft(c, key, ask, wrote.answer, {
        by: wrote.by,
        ...(wrote.switched ? { switched: wrote.switched } : {}),
      })
    }),
    'pacenote:skills:save-draft': answer((c, key, saved) => {
      const d = (saved ?? {}) as Record<string, unknown>
      return saveRepeatDraft(c, key, {
        name: check.name(d.name, c.locale),
        description: check.line(d.description, c.locale),
        text: check.text(d.text, c.locale),
        scope: check.scope(d.scope, c.locale),
      })
    }),
  }
}
