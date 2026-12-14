import { check, skillErrorWords } from './check.js'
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

export function skillCalls(
  contextOf: () => SkillsContext,
  log?: (error: unknown) => void
): Record<string, SkillCall> {
  const answer =
    (run: (context: SkillsContext, ...args: unknown[]) => unknown) =>
    (...args: unknown[]) => {
      const context = contextOf()
      try {
        return run(context, ...args)
      } catch (error) {
        log?.(error)
        return {
          error: skillErrorWords(error, context.locale, context.home),
        }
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
  }
}
