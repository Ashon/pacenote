import { homedir } from 'node:os'
import { readSkills } from '../../../src/skills/store.js'
import { readTranscript } from '../../../src/skills/steps.js'
import type { SkillUse } from '../../../src/skills/used.js'
import { recordUses, type SeenSession } from '../../../src/skills/uses.js'
import { readUses, sessionKey } from '../../../src/skills/uses-file.js'
import { readWork } from '../../../src/tasks/work.js'
import type { OpencodeSessions } from './opencode-sessions.js'
import type { SessionIndex } from './session-index.js'
import type { Session } from './session-log.js'

/** How often the sessions are read over for skill uses, at most */
const EVERY_MS = 30_000

/**
 * Keeps skills-uses.json up to date with your sessions (src/skills/uses.ts):
 * Claude Code's and Codex's from their logs (the session index), opencode's
 * that Pacenote opened from its CLI. Read over at most every 30 seconds, one
 * pass at a time; a session's log is read in full only when it used a skill
 * of yours, was offered one, or is a task's work.
 */
export function skillUses(deps: {
  dataDir: string
  index: SessionIndex
  opencode?: OpencodeSessions
  warn: (message: string) => void
  home?: string
}) {
  const { dataDir } = deps
  let running: Promise<void> | undefined
  let at = 0
  /** opencode's uses, by session, as of when it last wrote */
  const opencodeUses = new Map<
    string,
    { activeAt?: string; uses: SkillUse[] }
  >()

  /** Reads them over: all, or the one session (tool:id) */
  const pass = async (only?: string) => {
    if (!readSkills(dataDir).skills.length) return
    await deps.index.refresh()
    const entries = readWork(dataDir).entries.flatMap((entry) =>
      entry.kind === 'session' ? [entry] : []
    )
    const bySession = new Map(
      entries.flatMap((entry) =>
        entry.session
          ? [[`${entry.tool}:${entry.session}`, entry] as const]
          : []
      )
    )
    const offers = readUses(dataDir).offers
    const seen: SeenSession[] = []
    for (const summary of deps.index.sessions()) {
      if (only && only !== sessionKey(summary.tool, summary.session)) continue
      const entry = bySession.get(`${summary.tool}:${summary.session}`)
      const offered =
        offers[sessionKey(summary.tool, summary.session)] ??
        (entry ? offers[`entry:${entry.id}`] : undefined)
      if (!summary.skillsUsed.length && !offered && !entry) continue
      if (summary.tool === 'opencode') continue
      const timeline =
        summary.skillsUsed.length || offered
          ? (await readTranscript(summary.tool, summary.file))?.timeline
          : undefined
      seen.push({
        tool: summary.tool,
        session: summary.session,
        startedAt: summary.startedAt,
        lastAt: summary.lastAt,
        ...(entry ? { task: entry.task, entry: entry.id } : {}),
        uses: summary.skillsUsed,
        ...(timeline ? { timeline } : {}),
      })
    }
    // opencode: only the sessions Pacenote opened, asked again once they wrote;
    // the ones no longer in the work log are let go
    const opened = new Set(
      entries.flatMap((e) => (e.session ? [e.session] : []))
    )
    for (const session of opencodeUses.keys())
      if (!opened.has(session)) opencodeUses.delete(session)
    for (const entry of entries) {
      if (entry.tool !== 'opencode' || !entry.session || !deps.opencode)
        continue
      if (only && only !== sessionKey('opencode', entry.session)) continue
      const activeAt = deps.opencode.activeAt(entry.session)
      let known = opencodeUses.get(entry.session)
      if (!known || known.activeAt !== activeAt) {
        const uses = await deps.opencode.skillsUsed(entry as Session)
        known = { ...(activeAt ? { activeAt } : {}), uses: uses ?? [] }
        opencodeUses.set(entry.session, known)
      }
      seen.push({
        tool: 'opencode',
        session: entry.session,
        startedAt: entry.startedAt,
        lastAt: activeAt ?? entry.startedAt,
        task: entry.task,
        entry: entry.id,
        uses: known.uses,
      })
    }
    recordUses({ dataDir, home: deps.home ?? homedir() }, seen)
  }

  return {
    /** Reads the sessions over, unless that was done in the last 30 seconds */
    refresh(force = false): Promise<void> {
      if (running) return running
      if (!force && Date.now() - at < EVERY_MS) return Promise.resolve()
      at = Date.now()
      running = pass()
        .catch((error: unknown) =>
          deps.warn(`Could not read skill uses: ${(error as Error).message}`)
        )
        .finally(() => {
          running = undefined
        })
      return running
    },
    /**
     * Reads one session over now (tool:id), as its Wrap up opens: after a
     * pass under way, and leaving the next whole pass as it was
     */
    async refreshOne(key: string): Promise<void> {
      await running
      await pass(key).catch((error: unknown) =>
        deps.warn(`Could not read skill uses: ${(error as Error).message}`)
      )
    },
  }
}

export type SkillUsesRefresher = ReturnType<typeof skillUses>
