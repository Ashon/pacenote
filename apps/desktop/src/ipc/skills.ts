import { homedir } from 'node:os'
import { getLocale, localized } from '../../../../src/i18n/locale.js'
import { skillCalls } from '../../../../src/skills/calls.js'
import { text } from '../main.text.js'
import type { Desktop } from './context.js'
import type { Ipc } from './gate.js'

/**
 * Skills (src/skills): the skills Pacenote keeps in its data folder and links
 * into Claude Code, Codex and opencode. The window's alone, as they change
 * your tools' folders: your devices don't reach them. Each call checks what
 * it was sent (calls.ts) and answers the view again, or { error } worded in
 * the app's language.
 */
export function registerSkillsIpc(ipc: Ipc, desktop: Desktop): void {
  const calls = skillCalls(
    () => ({ dataDir: desktop.dataDir, home: homedir(), locale: getLocale() }),
    (error) => desktop.log.warn('Skills: a change did not happen', error)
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
}
