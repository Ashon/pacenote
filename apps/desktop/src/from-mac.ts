import { localized } from '../../../src/i18n/locale.js'
import { macsKey } from '../../../src/macs/channel.js'
import type { Macs } from '../../../src/macs/macs.js'
import {
  SETUP_KEYS,
  TODO_SETUP_KEYS,
  type FromMacMode,
  type SetupPayload,
} from '../../../src/macs/types.js'
import { text } from './main.text.js'
import type { SettingsStore } from './settings.js'
import type { SetupStore } from './setup.js'

/**
 * What your other Mac sent, as this Mac's setup takes it (FromMacMode):
 * Pace's its Slack app, who Pace answers and how Todo collects; Todo's
 * first run how Todo collects; a Mac set up already the key alone. This
 * Mac's own choices stay as they are.
 */
export function takeFromMac({
  mac,
  settings,
  setup,
}: {
  mac: Pick<Macs, 'joinGroup' | 'setFollow' | 'addAddress' | 'claimWhenReady'>
  settings: Pick<SettingsStore, 'save'>
  setup: Pick<SetupStore, 'save'>
}): (
  payload: SetupPayload,
  from: { name: string; address?: string },
  mode: FromMacMode
) => Promise<void> {
  return async (payload, from, mode) => {
    if (mode !== 'pace') {
      // The key your Macs know each other by; from Pacenote before 0.6.13,
      // the one its Slack app's token makes
      const token = payload.values.SLACK_APP_TOKEN
      const group =
        payload.group ?? (token ? macsKey(token).toString('base64') : '')
      if (!(await mac.joinGroup(group)))
        throw new Error(localized(text).noKeyToShare(from.name))
      if (mode === 'todo') {
        const values: Record<string, string> = {}
        for (const key of TODO_SETUP_KEYS) {
          const value = payload.values[key]
          if (typeof value === 'string') values[key] = value
        }
        const issues = settings.save({ ...values, TASKS: 'on' })
        if (issues.length > 0)
          throw new Error(issues.map((issue) => issue.message).join(' '))
      }
      await mac.setFollow(true)
      if (from.address) mac.addAddress(from.address)
      return
    }
    const values: Record<string, string> = {}
    for (const key of SETUP_KEYS) {
      const value = payload.values[key]
      if (typeof value === 'string') values[key] = value
    }
    if (!values.SLACK_APP_TOKEN || !values.SLACK_BOT_TOKEN)
      throw new Error(localized(text).noSlackAppToShare(from.name))
    const issues = settings.save(values)
    if (issues.length > 0)
      throw new Error(issues.map((issue) => issue.message).join(' '))
    // The key your Macs know each other by, kept only when it is not your
    // Slack app's own (saved just now): Add a device made it on a Mac with no
    // Slack app of its own
    if (payload.group) await mac.joinGroup(payload.group)
    const owner = (values.MENTION_ALLOWED_USERS ?? '').split(/[\s,]+/)[0]
    const me = payload.me ?? (owner ? { id: owner, name: owner } : undefined)
    setup.save({
      slack: 'app',
      step: 'review',
      fromMac: from.name,
      ...(me ? { me } : {}),
    })
    await mac.setFollow(true)
    if (from.address) mac.addAddress(from.address)
    // This is the Mac in use: Pace moves here once it runs
    mac.claimWhenReady()
  }
}
