import {
  ArrowLeft,
  MousePointerClick,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { KeyHint } from '@/components/ui/key-hint'
import { Swap } from '@/components/ui/motion'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tooltip, TooltipProvider } from '@/components/ui/tooltip'
import { openAiSheet } from '@/lib/ai-sheet'
import { desktopValue, useDesktopValue } from '@/lib/desktop'
import { sheetShape } from '@/lib/sheet-shape'
import { useText } from '@/lib/i18n'
import { ariaKeys, KEYS, keysLabel, useShortcut } from '@/lib/shortcuts'
import { useTasksPush } from '@/lib/tasks'
import { cn } from '@/lib/utils'
import { BotPage } from './components/pace/bot-page'
import {
  ResizeHandle,
  useStoredFlag,
  useStoredWidth,
  useWindowWidth,
} from './components/resize-handle'
import { Overview } from './components/pace/overview'
import { RunDetail } from './components/pace/run-detail'
import { RunList } from './components/pace/run-list'
import { SearchField } from './components/search-field'
import { SettingsPage } from './components/settings/settings-page'
import { Sidebar, type Section } from './components/sidebar'
import { StatusBar } from './components/status-bar'
import { TasksPage } from './components/tasks/tasks-page'
import { WindowKeys } from './components/window-keys'
import { YouPage } from './components/you/you-page'
import { SessionPage } from './components/sessions/session-page'
import { SessionsPage } from './components/sessions/sessions-page'
import { NewSessionPage } from './components/sessions/session-new'
import { SessionsSplit } from './components/sessions/sessions-nav'
import { lastPeriod, RecapPage } from './components/you/recap-page'
import type { RecapPeriod } from '@src/you/types'
import { AiSheet } from './components/setup/ai-sheet'
import { SetupWizard } from './components/setup/wizard'
import { text } from './App.text'

/**
 * The Debug section is only in builds made for development: the Vite dev
 * server, or VITE_PACENOTE_DEBUG=1 (pnpm desktop). Release builds (pnpm
 * desktop:build, pnpm package:mac) leave its code out, since the bundler drops
 * the import, and even a build with it shows it only in development runs.
 */
const DebugPage =
  import.meta.env.DEV || import.meta.env.VITE_PACENOTE_DEBUG === '1'
    ? lazy(() =>
        import('./components/pace/debug-page').then((module) => ({
          default: module.DebugPage,
        }))
      )
    : undefined
const showDebug = DebugPage !== undefined && !!window.pacenoteDesktop?.dev

type Route =
  | { page: 'overview' }
  | { page: 'runs'; id?: string }
  | {
      page: 'tasks'
      /** The task open in its row */
      id?: string
      /** A session's log, over the list */
      entry?: string
      /** Let your AI help opens over it (#/start) */
      ai?: true
    }
  | {
      page: 'sessions'
      /** One session's page */
      id?: string
      /** A new session's page, for the task when one is given */
      start?: { task?: string; group?: string }
    }
  | {
      page: 'you'
      /** The area open in its row */
      id?: string
      /** Skills instead of areas; the skill open, by name */
      skills?: { name?: string }
    }
  | {
      page: 'recap'
      period: RecapPeriod
      /** The period's key; the current one when none */
      key?: string
    }
  | { page: 'bot' }
  | { page: 'settings' }
  | { page: 'debug' }
  | { page: 'setup' }

/**
 * #/runs: the run list, #/runs/<id>: one run, #/tasks: your tasks,
 * #/tasks/<id>: one task open in its row (/log/<entry>: a session's log over
 * the list), #/sessions: the sessions on this Mac, #/sessions/<id>: one
 * session's page, #/sessions/new[/<task>]: starting one, for a task or not,
 * #/recap/<day|week|month>[/<key>]: what you did in a period,
 * #/you: where you contribute, #/you/<id>: one area open in its row,
 * #/you/skills: your skills, #/you/skills/<name>: one open over them, #/bot:
 * Pace's status and logs,
 * #/settings: Settings, #/setup: setting Pace up (its wizard), #/start:
 * Todo with Let your AI help over it (a new install's first run took the
 * window there before), #/debug: Debug (development builds), otherwise:
 * Overview
 */
/** The group a new session is for, as #/sessions/new/<task>?group=<id> says */
const groupOf = (hash: string): string | undefined =>
  /[?&]group=([^&#]+)/.exec(hash)?.[1]
    ? decodeURIComponent(/[?&]group=([^&#]+)/.exec(hash)![1]!)
    : undefined

function readRoute(): Route {
  const hash = window.location.hash
  const run = /^#\/runs\/([^/?#]+)/.exec(hash)?.[1]
  if (run) return { page: 'runs', id: decodeURIComponent(run) }
  if (hash.startsWith('#/runs')) return { page: 'runs' }
  const task = /^#\/tasks\/([^/?#]+)(?:\/log\/([^/?#]+))?/.exec(hash)
  if (task)
    return {
      page: 'tasks',
      id: decodeURIComponent(task[1]!),
      entry: task[2] ? decodeURIComponent(task[2]) : undefined,
    }
  if (hash.startsWith('#/tasks')) return { page: 'tasks' }
  if (hash.startsWith('#/sessions') && window.pacenoteDesktop?.sessions) {
    const start = /^#\/sessions\/new(?:\/([^/?#]+))?(?:[?#]|$)/.exec(hash)
    if (start)
      return {
        page: 'sessions',
        start: start[1]
          ? {
              task: decodeURIComponent(start[1]),
              // Continue here for a group: its tasks in one session
              ...(groupOf(hash) && { group: groupOf(hash) }),
            }
          : {},
      }
    const session = /^#\/sessions\/([^/?#]+)/.exec(hash)?.[1]
    return session
      ? { page: 'sessions', id: decodeURIComponent(session) }
      : { page: 'sessions' }
  }
  const recap = /^#\/recap(?:\/(day|week|month)(?:\/([^/?#]+))?)?/.exec(hash)
  if (recap)
    return {
      page: 'recap',
      period: (recap[1] as RecapPeriod | undefined) ?? lastPeriod(),
      key: recap[2] ? decodeURIComponent(recap[2]) : undefined,
    }
  const skill = /^#\/you\/skills(?:\/([^/?#]+))?(?:[/?#]|$)/.exec(hash)
  if (skill)
    return {
      page: 'you',
      skills: skill[1] ? { name: decodeURIComponent(skill[1]) } : {},
    }
  const area = /^#\/you\/([^/?#]+)/.exec(hash)?.[1]
  if (area) return { page: 'you', id: decodeURIComponent(area) }
  if (hash.startsWith('#/you')) return { page: 'you' }
  if (hash.startsWith('#/bot')) return { page: 'bot' }
  if (hash.startsWith('#/settings')) return { page: 'settings' }
  if (hash.startsWith('#/setup')) return { page: 'setup' }
  if (hash.startsWith('#/start')) return { page: 'tasks', ai: true }
  if (hash.startsWith('#/debug') && showDebug) return { page: 'debug' }
  return { page: 'overview' }
}

function useRoute(): [Route, (hash: string) => void] {
  const [route, setRoute] = useState(readRoute)
  useEffect(() => {
    const onChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return [route, (hash) => (window.location.hash = hash)]
}

/** Sidebar widths, and the window width below which it keeps only icons */
const SIDEBAR = { full: 224, compact: 64, below: 900 }
/** Run list width inside the content surface: default and splitter range */
const LIST_WIDTH = { default: 320, min: 260, max: 520 }
/** What the run detail keeps beside the list; narrower shows one at a time */
const DETAIL_MIN_WIDTH = 440
/** The content surface's margin to the window's right edge */
const SURFACE_MARGIN = 12

export default function App() {
  const [route, go] = useRoute()
  const [q, setQ] = useState('')
  const windowWidth = useWindowWidth()
  const isMacDesktop = window.pacenoteDesktop?.platform === 'darwin'
  const fullScreen = useFullScreen()
  useSheetShape(fullScreen)
  // An AI tool's work on your tasks shows everywhere as it happens.
  useTasksPush()
  const [collapsed, setCollapsed] = useStoredFlag(
    'pacenote.sidebar.collapsed',
    false
  )
  const compact = collapsed || windowWidth < SIDEBAR.below
  const section: Section = route.page === 'setup' ? 'overview' : route.page
  // #/start: Todo, with Let your AI help open over it
  const startAi = route.page === 'tasks' && route.ai
  useEffect(() => {
    if (!startAi) return
    openAiSheet()
    window.history.replaceState(null, '', '#/tasks')
  }, [startAi])

  // Cmd+B shows or hides the sidebar's labels, as in most macOS apps.
  useShortcut(KEYS.sidebar, () => setCollapsed(!collapsed), {
    when: route.page !== 'setup',
  })

  // Searching is for runs, so typing moves to the run list.
  const search = (value: string) => {
    setQ(value)
    if (value && route.page !== 'runs') go('#/runs')
  }

  const surfaceWidth =
    windowWidth - (compact ? SIDEBAR.compact : SIDEBAR.full) - SURFACE_MARGIN

  // Pace's setup takes the whole window; leaving it swaps the app back in.
  return (
    <TooltipProvider delayDuration={300}>
      {/* Let your AI help: over whatever screen opened it */}
      <AiSheet />
      <Swap id={route.page === 'setup' ? 'setup' : 'app'} className="h-full">
        {route.page === 'setup' ? (
          <SetupWizard onLeave={go} />
        ) : (
          <div className="flex h-full flex-col bg-sidebar">
            <WindowKeys onTasks={route.page === 'tasks'} go={go} />
            {/* Three columns keep the search centered on the window; the
                left one clears the traffic lights and holds the sidebar
                toggle. In full screen there are none, and the toggle lines
                up with the sidebar's icons. */}
            <header className="titlebar-drag grid h-12 shrink-0 grid-cols-[1fr_minmax(0,520px)_1fr] items-center gap-3 px-3">
              <div
                className={cn(
                  'motion-layout flex',
                  isMacDesktop && (fullScreen ? 'pl-1' : 'pl-[72px]')
                )}
              >
                <SidebarToggle
                  compact={compact}
                  forced={windowWidth < SIDEBAR.below}
                  onToggle={() => setCollapsed(!collapsed)}
                />
              </div>
              <SearchField value={q} onChange={search} />
              <div />
            </header>
            <div className="flex min-h-0 flex-1">
              <Sidebar
                active={section}
                compact={compact}
                onNavigate={(next) =>
                  go(next === 'overview' ? '#/' : `#/${next}`)
                }
                showDebug={showDebug}
              />
              {/* One surface holds the whole screen. Its parts are told
                  apart by space and hairlines, not by cards of their own.
                  Moving to another section swaps what it shows. */}
              <main
                className="content-surface mr-3 min-w-0 flex-1 overflow-hidden rounded-[20px] bg-card"
                style={{ boxShadow: 'var(--card-shadow)' }}
              >
                <Swap id={route.page} className="h-full">
                  {route.page === 'bot' ? (
                    <BotPage />
                  ) : route.page === 'tasks' ? (
                    // The same list whether a task is open or not, so its
                    // tab and scroll stay as they were
                    <TasksPage openId={route.id} logEntry={route.entry} />
                  ) : route.page === 'sessions' ? (
                    // A session's page and New session have your sessions
                    // beside them, kept as you move between them
                    route.start || route.id ? (
                      <SessionsSplit current={route.id}>
                        {route.start ? (
                          <NewSessionPage
                            key={`${route.start.task ?? 'new'}${route.start.group ?? ''}`}
                            task={route.start.task}
                            group={route.start.group}
                          />
                        ) : (
                          <SessionPage key={route.id} id={route.id!} />
                        )}
                      </SessionsSplit>
                    ) : (
                      <SessionsPage />
                    )
                  ) : route.page === 'recap' ? (
                    <RecapPage period={route.period} periodKey={route.key} />
                  ) : route.page === 'you' ? (
                    <YouPage openId={route.id} skills={route.skills} />
                  ) : route.page === 'settings' ? (
                    <SettingsPage />
                  ) : route.page === 'debug' ? (
                    <Suspense>{DebugPage && <DebugPage />}</Suspense>
                  ) : route.page === 'runs' ? (
                    <RunsPage
                      q={q}
                      selectedId={route.id}
                      width={surfaceWidth}
                      onSelect={(id) => go(id ? `#/runs/${id}` : '#/runs')}
                    />
                  ) : (
                    <ScrollArea className="h-full">
                      <Overview />
                    </ScrollArea>
                  )}
                </Swap>
              </main>
            </div>
            <StatusBar onOpenRoute={go} />
          </div>
        )}
      </Swap>
    </TooltipProvider>
  )
}

const fullScreen = desktopValue(() => {
  const bridge = window.pacenoteDesktop?.fullScreen
  return bridge && { read: () => bridge.get(), onChange: bridge.onChange }
})

/** Whether the window is in macOS full screen, where its traffic lights hide */
function useFullScreen(): boolean {
  return useDesktopValue(fullScreen) ?? false
}

/**
 * Sets a sheet's gap and corners on the root, concentric with the window's
 * own corners; in full screen they are square, and nothing is to follow
 */
function useSheetShape(fullScreen: boolean) {
  const corners = fullScreen ? 0 : (window.pacenoteDesktop?.windowCorners ?? 0)
  useEffect(() => {
    const { gap, radius } = sheetShape(corners)
    const root = document.documentElement.style
    root.setProperty('--sheet-gap', `${gap}px`)
    root.setProperty('--sheet-radius', `${radius}px`)
  }, [corners])
}

/**
 * Shows or hides the sidebar's labels, like Cmd+B. A window too narrow for them
 * keeps the icons only, and the button says so instead of doing nothing.
 */
function SidebarToggle({
  compact,
  forced,
  onToggle,
}: {
  compact: boolean
  /** The window is too narrow for the labels */
  forced: boolean
  onToggle: () => void
}) {
  const t = useText(text)
  const key = keysLabel(KEYS.sidebar)
  const label = compact ? t.showLabels : t.hideLabels
  const Icon = compact ? PanelLeftOpen : PanelLeftClose
  return (
    <Tooltip
      side="bottom"
      content={forced ? t.tooNarrow : t.withKey(label, key)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={!compact}
        aria-disabled={forced || undefined}
        aria-keyshortcuts={forced ? undefined : ariaKeys(KEYS.sidebar)}
        onClick={forced ? undefined : onToggle}
        className={cn(
          'relative grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors',
          forced ? 'opacity-50' : 'hover:bg-selected/50 hover:text-foreground'
        )}
      >
        <Icon className="size-[18px]" strokeWidth={1.75} />
        {!forced && <KeyHint keys={KEYS.sidebar} />}
      </button>
    </Tooltip>
  )
}

/**
 * The run list and the selected run, side by side in the one surface with a
 * line between them. When the surface is too narrow for both, it shows one at a
 * time: the list, or the run with a way back.
 */
function RunsPage({
  q,
  selectedId,
  width,
  onSelect,
}: {
  q: string
  selectedId?: string
  width: number
  onSelect: (id?: string) => void
}) {
  const t = useText(text)
  const [listWidth, setListWidth] = useStoredWidth(
    'pacenote.runList.width',
    LIST_WIDTH.default
  )
  const listMax = Math.max(
    LIST_WIDTH.min,
    Math.min(LIST_WIDTH.max, width - DETAIL_MIN_WIDTH)
  )
  const listShown = Math.min(listMax, Math.max(LIST_WIDTH.min, listWidth))
  const split = width - LIST_WIDTH.min >= DETAIL_MIN_WIDTH

  if (!split)
    return selectedId ? (
      <div className="flex h-full flex-col">
        <button
          type="button"
          onClick={() => onSelect()}
          className="flex h-10 shrink-0 items-center gap-1.5 border-b border-border px-4 text-row text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {t.runs}
        </button>
        <div className="min-h-0 flex-1">
          <RunDetail key={selectedId} id={selectedId} />
        </div>
      </div>
    ) : (
      <RunList q={q} selectedId={selectedId} onSelect={onSelect} />
    )

  return (
    <div className="flex h-full">
      <div
        className="relative shrink-0 border-r border-border"
        style={{ width: listShown }}
      >
        <RunList q={q} selectedId={selectedId} onSelect={onSelect} />
        <ResizeHandle
          value={listShown}
          min={LIST_WIDTH.min}
          max={listMax}
          onChange={setListWidth}
          onReset={() => setListWidth(LIST_WIDTH.default)}
          label={t.resizeRunList}
        />
      </div>
      <div className="min-w-0 flex-1">
        {selectedId ? (
          <RunDetail key={selectedId} id={selectedId} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-copy text-muted-foreground">
            <MousePointerClick className="size-5" strokeWidth={1.75} />
            {t.pickRun}
          </div>
        )}
      </div>
    </div>
  )
}
