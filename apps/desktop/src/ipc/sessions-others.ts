import type {
  MacSessions,
  SessionsView,
  SessionTalk,
} from '../../../../src/sessions/types.js'
import { SingleFlight } from '../../../../src/single-flight.js'
import type { Desktop } from './context.js'
import type { Ipc } from './gate.js'
import type { SessionsDeps } from './session-rows.js'

/**
 * The sessions on your other Macs linked to this one, read from each as it
 * shows them: the window here lists them and shows one's page
 */
export function registerOtherSessionsIpc(
  ipc: Ipc,
  { log }: Desktop,
  otherMacs: SessionsDeps['otherMacs']
): void {
  /** Each other Mac's read of its sessions, while one is under way */
  const othersReading = new Map<string, SingleFlight<MacSessions>>()
  /** The Macs that did not answer last time: said in the log once */
  const unanswered = new Set<string>()
  /** Another Mac's sessions, or why it shows none */
  const otherSessions = async (mac: {
    id: string
    name: string
    sessions?: boolean
  }): Promise<MacSessions> => {
    const shown = { id: mac.id, name: mac.name }
    // Pacenote there says whether it shows them from 0.6.38 on
    if (mac.sessions === undefined) return { mac: shown, missing: 'update' }
    if (!mac.sessions || !otherMacs) return { mac: shown, missing: 'off' }
    try {
      const view = (await otherMacs.ask(
        mac.id,
        'sessions.view',
        []
      )) as SessionsView | null
      unanswered.delete(mac.id)
      return view?.on ? { mac: shown, view } : { mac: shown, missing: 'off' }
    } catch (error) {
      if (!unanswered.has(mac.id))
        log.warn(
          `Could not read the sessions on ${mac.name}: ${(error as Error).message}`
        )
      unanswered.add(mac.id)
      return { mac: shown, missing: 'unreachable' }
    }
  }

  /**
   * The sessions on your other Macs linked to this one, each as it shows
   * them
   */
  ipc.windowOnly(
    'pacenote:sessions:others',
    () => [],
    async (): Promise<MacSessions[]> => {
      const macs = otherMacs?.linked() ?? []
      for (const id of othersReading.keys())
        if (!macs.some((mac) => mac.id === id)) othersReading.delete(id)
      return Promise.all(
        macs.map((mac) => {
          let reading = othersReading.get(mac.id)
          if (!reading) {
            reading = new SingleFlight<MacSessions>()
            othersReading.set(mac.id, reading)
          }
          return reading.run(() => otherSessions(mac))
        })
      )
    }
  )

  /**
   * A session's page on another of your Macs, read from there; null when
   * that Mac is not linked or does not show its sessions. It throws while
   * the Mac does not answer, so the page keeps what it showed.
   */
  ipc.windowOnly(
    'pacenote:sessions:other-talk',
    () => null,
    async (macId, id): Promise<SessionTalk | null> => {
      const mac = otherMacs?.linked().find((each) => each.id === macId)
      if (!otherMacs || !mac?.sessions || typeof id !== 'string') return null
      const talk = (await otherMacs.ask(mac.id, 'sessions.talk', [
        id,
      ])) as SessionTalk | null
      return talk ? { ...talk, mac: { id: mac.id, name: mac.name } } : null
    }
  )
}
