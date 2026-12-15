import { homedir } from 'node:os'
import { getLocale, localized } from '../../../../src/i18n/locale.js'
import { skillCalls } from '../../../../src/skills/calls.js'
import type { SkillUsesRefresher } from '../skill-uses.js'
import { keepSpent } from '../../../../src/history/spent.js'
import { CLI_NAMES } from '../../../../src/tasks/own-ai.js'
import type { RecapView } from '../../../../src/you/types.js'
import { runPlainWork } from '../headless.js'
import { text } from '../main.text.js'
import { refusalOf } from '../own-ai.js'
import { text as writerText } from '../recap-writer.text.js'
import type { Desktop } from './context.js'
import type { Ipc } from './gate.js'

/**
 * Skills (src/skills): the skills Pacenote keeps in its data folder and links
 * into Claude Code, Codex and opencode. The window's alone, as they change
 * your tools' folders: your devices don't reach them. Each call checks what
 * it was sent (calls.ts) and answers the view again, or { error } worded in
 * the app's language.
 */
export function registerSkillsIpc(
  ipc: Ipc,
  desktop: Desktop,
  you: {
    recapNow: (period: 'week', key: string) => Promise<RecapView | null>
  },
  uses?: SkillUsesRefresher
): void {
  const { dataDir, ownAi, ownWork, opencodeRun, log } = desktop
  // A skill from repeated work: drafted by the CLI that does Pacenote's own
  // work, headless with no tools, falling back as Write it up does
  const write = async (prompt: string, title = 'Pacenote: draft a skill') => {
    const ran = await ownAi.run(async (cli) => {
      const { output, failed } = await runPlainWork({
        ...ownWork(cli),
        opencode: opencodeRun(),
        spent: (usage) => keepSpent(dataDir, 'skill', usage),
        prompt,
        title,
      })
      if (output && 'text' in output) return { text: output.text }
      const name = CLI_NAMES[cli]
      const t = localized(writerText)
      return failed({ slow: t.slow(name), nothing: t.nothing(name) })
    }, refusalOf)
    if ('resting' in ran) return { error: localized(text).bothResting }
    if ('error' in ran.result) {
      log.warn(`Could not draft a skill: ${ran.result.error}`)
      return { error: ran.result.error }
    }
    return {
      answer: ran.result.text,
      by: ran.by,
      ...(ran.switched ? { switched: ran.switched } : {}),
    }
  }
  const calls = skillCalls(
    () => ({ dataDir, home: homedir(), locale: getLocale() }),
    (error) => log.warn('Skills: a change did not happen', error),
    { recapNow: (week) => you.recapNow('week', week), write },
    uses
  )
  const denied = () => ({ error: localized(text).notAllowed })
  const handle = (channel: string) => {
    const call = calls[channel]
    if (!call) throw new Error(`No skills call ${channel}`)
    ipc.windowOnly(channel, denied, call)
  }
  handle('pacenote:skills:list')
  handle('pacenote:skills:get')
  handle('pacenote:skills:create')
  handle('pacenote:skills:install')
  handle('pacenote:skills:uninstall')
  handle('pacenote:skills:set-state')
  handle('pacenote:skills:edit')
  handle('pacenote:skills:revert')
  handle('pacenote:skills:import')
  handle('pacenote:skills:repair')
  // The recap's Repeated work card
  handle('pacenote:skills:different-work')
  handle('pacenote:skills:dismiss')
  handle('pacenote:skills:draft')
  // The recap's review of your skills (phase 4)
  handle('pacenote:skills:not-now')
  handle('pacenote:skills:tune')
  handle('pacenote:skills:save-tune')
  handle('pacenote:skills:keep-tune')
  // How sessions used a skill, and what you said of them (H9, H15)
  if (uses) {
    handle('pacenote:skills:uses')
    handle('pacenote:skills:feedback')
  }
  handle('pacenote:skills:save-draft')
}
