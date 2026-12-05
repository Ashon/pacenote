import { Notification } from 'electron'
import path from 'node:path'
import { keepSpent } from '../../../src/history/spent.js'
import type { TokenUsage } from '../../../src/history/usage.js'
import { localized } from '../../../src/i18n/locale.js'
import type { Logger } from '../../../src/logger.js'
import type { SessionAsk, SessionLive } from '../../../src/sessions/types.js'
import { text as hostText } from './session-host.text.js'
import type { MainWindow } from './window.js'

/**
 * What a session Pacenote runs tells while out of sight, as notifications:
 * that it asks something, that its turn is done. Clicked, its page.
 */
export function sessionNotices(
  tool: 'claude' | 'codex',
  {
    mainWindow,
    dataDir,
    log,
  }: {
    mainWindow: Pick<MainWindow, 'isFocused' | 'show' | 'send'>
    dataDir: string
    log: Pick<Logger, 'warn'>
  }
) {
  const by = tool === 'claude' ? 'Claude Code' : 'Codex'
  const notice = (session: string, title: string, body: string) => {
    if (mainWindow.isFocused() || !Notification.isSupported()) return
    const shown = new Notification({ title, body })
    shown.on('click', () =>
      mainWindow.show(`#/sessions/${encodeURIComponent(`${tool}:${session}`)}`)
    )
    shown.on('failed', (_event, error) =>
      log.warn(`Could not show a notification: ${error}`)
    )
    shown.show()
  }
  return {
    onSpent: (_session: string, usage: TokenUsage) =>
      keepSpent(dataDir, 'session', usage),
    onChange: (session: string) =>
      mainWindow.send('pacenote:sessions:changed', `${tool}:${session}`),
    onLive: (session: string, live: SessionLive) =>
      mainWindow.send('pacenote:sessions:live', {
        id: `${tool}:${session}`,
        live,
      }),
    onAsk: (session: string, cwd: string, ask: SessionAsk) => {
      const t = localized(hostText)
      notice(
        session,
        t.asks(ask.kind, ask.tool, by),
        t.inFolder(ask.what.split('\n')[0] ?? '', path.basename(cwd))
      )
    },
    onDone: (session: string, cwd: string, did: string) => {
      const t = localized(hostText)
      notice(
        session,
        t.done(by),
        t.inFolder(did || t.doneTurn, path.basename(cwd))
      )
    },
  }
}
