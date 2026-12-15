import { statSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import {
  getLocale,
  localized,
  type Locale,
} from '../../../../src/i18n/locale.js'
import {
  leaveArea,
  mergeAreas,
  renameArea,
  takeOut,
} from '../../../../src/you/areas.js'
import { cleanNote, noteArea, undoPaceNote } from '../../../../src/you/note.js'
import {
  countRecap,
  keepWritten,
  periodKey,
  periodRange,
  periodWords,
  RECAP_PERIODS,
  recapPrompt,
  type RecapPeriod,
  type RecapView,
} from '../../../../src/you/recap.js'
import { keepRecapSpend } from '../../../../src/you/spent.js'
import {
  changeYou,
  checkAccounts,
  countYou,
  readYou,
} from '../../../../src/you/store.js'
import type { YouFile, YouView } from '../../../../src/you/types.js'
import { text } from '../main.text.js'
import { refusalOf } from '../own-ai.js'
import { writeRecap } from '../recap-writer.js'
import type { SessionIndex, SessionSummary } from '../session-index.js'
import {
  weekRepeats,
  type AloneSession,
  type WeekLook,
} from '../../../../src/skills/week.js'
import { REPEAT_DAYS } from '../../../../src/skills/repeats.js'
import { redactSecrets } from '../../../../src/broker/redact.js'
import { recapSkills } from '../../../../src/skills/recap-skills.js'
import { REVIEW_FILE } from '../../../../src/skills/review-file.js'
import { SKILLS_FILE } from '../../../../src/skills/store.js'
import { USES_FILE } from '../../../../src/skills/uses-file.js'
import type { SkillUsesRefresher } from '../skill-uses.js'
import type { Desktop } from './context.js'
import type { Ipc } from './gate.js'
import { DAY, inTime } from '../../../../src/time.js'
import { yourFolder } from '../../../../src/tasks/folders.js'
import { RepoLookup } from '../session-links.js'
import { SingleFlight } from '../../../../src/single-flight.js'

/**
 * You and Recap: where you contribute and what you did in a day, a week or a
 * month, counted from your tasks, your sessions and Pace's answers on this
 * Mac (src/you), each at most every minute, with your fixes to the areas and
 * Write it up
 */
export function registerYouIpc(
  ipc: Ipc,
  desktop: Desktop,
  /** Your sessions' logs, for a week's repeated work (src/skills/week.ts) */
  index: SessionIndex,
  skillUses?: SkillUsesRefresher
): {
  recapNow: (period: RecapPeriod, key: string) => Promise<RecapView | null>
} {
  const { dataDir, reader, ownAi, ownWork, opencodeRun, log } = desktop
  // You: where you contribute, from your tasks and your sessions on this Mac
  // (src/you). Counted at most every minute, in the background once there is
  // a count to show; a fix applies at once and is counted again with it.
  const YOU_EVERY_MS = 60_000
  // Worded in the app's language, so a count in another one is counted again
  let you: { view: YouView; at: number; locale: Locale } | undefined
  const counting = new SingleFlight<YouView>()
  const countYouNow = (): Promise<YouView> => {
    return counting.run(async () => {
      await checkAccounts(dataDir, desktop.toolPath()).catch(() => undefined)
      const locale = getLocale()
      const view = await countYou({ dataDir, home: homedir(), keep: true })
      you = { view, at: Date.now(), locale }
      return view
    })
  }
  ipc.handle('pacenote:you:get', null, () => {
    if (!you || you.locale !== getLocale()) return countYouNow()
    if (Date.now() - you.at > YOU_EVERY_MS) void countYouNow()
    return you.view
  })
  const fixYou = async (change: (file: YouFile) => YouFile) => {
    changeYou(dataDir, change)
    // A count under way may have read the areas before the fix.
    await counting.running?.catch(() => undefined)
    return countYouNow()
  }
  const short = (value: unknown) =>
    typeof value === 'string' && value.length < 200 ? value : undefined
  /** A fix to an area by one more name: its new name, a part, another area */
  const fixArea =
    (fix: (file: YouFile, area: string, other: string) => YouFile) =>
    (id: unknown, value: unknown) => {
      const area = short(id)
      const other = short(value)
      return area && other ? fixYou((file) => fix(file, area, other)) : null
    }
  ipc.handle('pacenote:you:confirm', null, () =>
    fixYou((file) => ({ ...file, confirmedAt: new Date().toISOString() }))
  )
  ipc.handle('pacenote:you:rename', null, fixArea(renameArea))
  ipc.handle('pacenote:you:take-out', null, fixArea(takeOut))
  ipc.handle('pacenote:you:merge', null, fixArea(mergeAreas))
  ipc.handle('pacenote:you:leave', null, (id, left) => {
    const area = short(id)
    return area ? fixYou((file) => leaveArea(file, area, left === true)) : null
  })
  // An area's note, as you wrote it: an empty one clears it
  ipc.handle('pacenote:you:note', null, (id, value) => {
    const area = short(id)
    const note = cleanNote(value)
    return area && note !== null
      ? fixYou((file) => noteArea(file, area, note))
      : null
  })
  // Takes Pace's last change to an area's note back
  ipc.handle('pacenote:you:undo-note', null, (id) => {
    const area = short(id)
    return area ? fixYou((file) => undoPaceNote(file, area) ?? file) : null
  })
  // Recap: what you did in a day, a week or a month (src/you/recap.ts),
  // counted again at most every minute; Write it up asks Claude Code with no
  // tools, only when you click it.
  const RECAP_EVERY_MS = 60_000
  const recaps = new Map<
    string,
    { view: RecapView; at: number; skills: string }
  >()
  // What the recap says of your skills changes with these: a recap kept
  // before one changed is counted again (a saved tune, Not now, a new use)
  const skillsStamp = () =>
    [SKILLS_FILE, USES_FILE, REVIEW_FILE]
      .map((name) => {
        try {
          return statSync(path.join(dataDir, name)).mtimeMs
        } catch {
          return 0
        }
      })
      .join(':')
  const periodOf = (value: unknown): RecapPeriod | undefined =>
    RECAP_PERIODS.find((period) => period === value)
  const recapRuns = (since: Date) =>
    reader
      .list({ kind: 'mention', limit: 1000 })
      .filter((run) => Date.parse(run.startedAt) >= since.getTime() - DAY)
      .map((run) => ({
        at: run.startedAt,
        label: run.conversationLabel,
        request: run.request,
      }))
  // A week's work you repeated, to make a skill of; none when it can't tell.
  // Reading the logs waits at most this long, so a recap never hangs on it.
  const REPEATS_WAIT_MS = 90_000
  const repoLookup = new RepoLookup()
  // What a session is called: its title, else what you typed first, with
  // secrets out before it is kept (skills-repeats.json) or shown
  const sessionTitle = (found: SessionSummary) =>
    redactSecrets(
      found.title ??
        found.autoTitle ??
        (found.prompts[0]?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
    )
  // Your Claude Code and Codex sessions in the week's two weeks: the ones
  // linked to no task are looked at too (week.ts leaves out the linked ones)
  const aloneSessions = async (view: RecapView): Promise<AloneSession[]> => {
    const until = Math.min(Date.parse(view.end), Date.now())
    const since = until - REPEAT_DAYS * DAY
    const sessions = index.sessions().filter((s) => {
      const at = Date.parse(s.startedAt)
      return (
        at >= since &&
        at <= until &&
        (s.tool === 'claude' || s.tool === 'codex') &&
        s.source !== 'subagent' &&
        yourFolder(homedir(), s.cwd, [dataDir])
      )
    })
    const repos = await repoLookup.all(sessions.map((s) => s.cwd))
    return sessions.map((s) => {
      const repo = repos.get(s.cwd)?.name
      return {
        tool: s.tool as AloneSession['tool'],
        id: s.session,
        file: s.file,
        title: sessionTitle(s),
        startedAt: s.startedAt,
        lastAt: s.lastAt,
        cwd: s.cwd,
        ...(repo ? { repo } : {}),
      }
    })
  }
  // One look a week at a time, whoever asks (the recap here, a device, a
  // write-up); one asked again waits for the one under way, then looks
  const looking = new Map<string, Promise<WeekLook>>()
  const lookWeek = (view: RecapView, again: boolean): Promise<WeekLook> => {
    const running = looking.get(view.key)
    if (running && !again) return running
    const look: Promise<WeekLook> = (async () => {
      if (running) await running.catch(() => undefined)
      await index.refresh()
      return weekRepeats({
        dataDir,
        week: view.key,
        end: view.end,
        current: view.current,
        again,
        alone: () => aloneSessions(view),
        session: (id) => {
          const found = index.session(id)
          return (
            found && {
              file: found.file,
              title: sessionTitle(found),
              startedAt: found.startedAt,
              lastAt: found.lastAt,
            }
          )
        },
      })
    })().finally(() => {
      if (looking.get(view.key) === look) looking.delete(view.key)
    })
    looking.set(view.key, look)
    return look
  }
  const repeatsOf = async (view: RecapView, again = false) => {
    const started = Date.now()
    const looked = lookWeek(view, again)
    try {
      const found = await inTime(looked, REPEATS_WAIT_MS)
      const took = ((Date.now() - started) / 1000).toFixed(1)
      if (!found) {
        log.warn(
          `Repeated work in ${view.key}: no answer in ${took}s, shown without it`
        )
        // Still kept once it is done, for the next count to show
        looked.catch(() => undefined)
        return undefined
      }
      const { look } = found
      log.info(
        `Repeated work in ${view.key}: ${look ? `${look.tasks} tasks, ${look.sessions + look.alone} sessions (${look.alone} with no task), ` : 'as kept, '}${found.items.length} found, took ${took}s`
      )
      return found
    } catch (error) {
      log.warn(`Could not look for repeated work in ${view.key}`, error)
      return undefined
    }
  }
  // How long a recap waits for You's count before it counts without it
  const YOU_WAIT_MS = 60_000
  const countRecapNow = async (
    period: RecapPeriod,
    key: string,
    /** Its repeated work: looked at again (a write-up written again), or not
     * yet (the count the write-up is written from) */
    repeats: 'look' | 'again' | 'skip' = 'look'
  ) => {
    // The areas the recap puts work in are the ones You shows. The last ones
    // counted are kept in you.json, which the recap reads: with them there, a
    // count that hangs is waited for only so long; with none yet, it is
    // waited for, as the week's work would have no area to go in.
    if (!you) {
      const counting = countYouNow().catch(() => undefined)
      if (readYou(dataDir).areas.length) await inTime(counting, YOU_WAIT_MS)
      else await counting
    }
    const counted = await countRecap({
      dataDir,
      home: homedir(),
      period,
      key,
      runs: recapRuns,
    })
    if (counted && period === 'week' && repeats !== 'skip') {
      const found = await repeatsOf(counted.view, repeats === 'again')
      if (found?.items.length) counted.view.repeated = found.items
      if (found?.look) counted.view.repeatLook = found.look
    }
    // What the week and the month say of your skills (phase 4)
    if (counted && (period === 'week' || period === 'month'))
      try {
        await skillUses?.refresh()
        Object.assign(
          counted.view,
          recapSkills(
            { dataDir, home: homedir(), locale: getLocale() },
            counted.view
          )
        )
      } catch (error) {
        log.warn(`Could not review skills in ${counted.view.key}`, error)
      }
    // A count without its repeated work (the one a write-up is written
    // from) is not kept: the recap would show none for a minute
    if (counted && !(period === 'week' && repeats === 'skip'))
      recaps.set(`${getLocale()}:${period}:${key}`, {
        view: counted.view,
        at: Date.now(),
        skills: skillsStamp(),
      })
    return counted
  }
  ipc.handle('pacenote:recap:get', null, async (period, key) => {
    const which = periodOf(period)
    if (!which) return null
    const at =
      typeof key === 'string' && periodRange(which, key)
        ? key
        : periodKey(which, new Date())
    const kept = recaps.get(`${getLocale()}:${which}:${at}`)
    if (
      kept &&
      Date.now() - kept.at < RECAP_EVERY_MS &&
      kept.skills === skillsStamp()
    )
      return kept.view
    return (await countRecapNow(which, at))?.view ?? null
  })
  const writeRecapNow = async (period: unknown, key: unknown) => {
    const t = localized(text)
    const which = periodOf(period)
    if (!which || typeof key !== 'string') return { error: t.notARecap }
    const counted = await countRecapNow(which, key, 'skip')
    if (!counted) return { error: t.notARecap }
    const { view, commits } = counted
    if (view.areas.length === 0) return { error: t.nothingToWriteUp }
    const prompt = recapPrompt(view, periodWords(view), commits)
    const ran = await ownAi.run(async (cli) => {
      const result = await writeRecap({
        ...ownWork(cli),
        opencode: opencodeRun(),
        prompt,
      })
      // Spent whether it wrote or not, for the Overview's tokens
      if (result.usage)
        keepRecapSpend(dataDir, {
          at: new Date().toISOString(),
          usage: result.usage,
        })
      return result
    }, refusalOf)
    // Asked to write it again, a week looks for repeated work again even
    // when the write-up could not be written
    const lookedAgain = async () =>
      which === 'week'
        ? (await countRecapNow(which, key, 'again'))?.view
        : undefined
    if ('resting' in ran)
      return { error: localized(text).bothResting, view: await lookedAgain() }
    const { result } = ran
    if ('error' in result) {
      log.warn(`Could not write up the recap of ${key}: ${result.error}`)
      return { error: result.error, view: await lookedAgain() }
    }
    keepWritten(dataDir, which, key, {
      text: result.text,
      at: new Date().toISOString(),
      by: ran.by,
      ...(ran.switched ? { switched: ran.switched } : {}),
    })
    // A week written up again looks for repeated work again, a week over too
    return { view: (await countRecapNow(which, key, 'again'))?.view }
  }
  // Write it up: here, or asked by a device of yours (DeviceAsks)
  ipc.handleDenying(
    'pacenote:recap:write',
    () => ({ error: localized(text).notARecap }),
    writeRecapNow
  )
  return {
    /** A recap counted again now: after a change to its repeated work */
    recapNow: async (period, key) =>
      (await countRecapNow(period, key))?.view ?? null,
  }
}
