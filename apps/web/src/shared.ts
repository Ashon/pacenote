/**
 * The app's public face to the phone and iPad app (Ashon/pacenote-mobile),
 * which keeps this repository as its `pacenote` submodule and draws itself
 * from here: its vite config points `@` at this src and `@src` at the Mac's
 * own code, so `@/shared` is what it takes and nothing else. What is not
 * listed here the app leaves alone: the Mac may move, rename and redraw it,
 * and the app takes the next commit of the submodule as it is.
 *
 * A change here takes something the app uses: keep its name working here, or
 * bring the app's side along (a change both need goes to this repository
 * first, then to the submodule's commit). A screen or helper the app comes to
 * need: it joins the right section below, and the app imports it from here.
 */

// The Mac's own screens, which a phone and an iPad draw as the Mac does, each
// asking the Mac for what it shows (the app's bridge.ts answers the calls
// these make to window.pacenoteDesktop, with src/macs/asks.ts on the Mac)
export { BotPage } from './components/pace/bot-page'
export { Overview } from './components/pace/overview'
export { RecapPage, type RecapAlone } from './components/you/recap-page'
export { RunDetail } from './components/pace/run-detail'
export { RunList } from './components/pace/run-list'
export { SettingsPage } from './components/settings/settings-page'
export { YouPage } from './components/you/you-page'
// The sessions on the Mac, a session's page to talk to it there, and a new
// one (from a task's Continue here): the Mac runs them, the device talks
export { SessionsPage } from './components/sessions/sessions-page'
export { SessionPage } from './components/sessions/session-page'
export { NewSessionPage } from './components/sessions/session-new'
// Your sessions beside a session's page and New session, as the Mac lists
// them: an iPad's too, none on a phone
export { SessionsSplit } from './components/sessions/sessions-nav'
export { PacenoteMark } from './components/logo'
// The mark at work, which the app's pull to refresh shows as it waits
export { PaceSpinner } from './components/pace-spinner'
// A task's line under its title, as the Mac's Todo row draws it: who, where
// and when, then the pills each screen adds
export {
  AreaPill,
  Pill,
  StagePill,
  TaskMeta,
  whereOf,
  whoOf,
} from './components/tasks/task-meta'

// The screens' words, in English and Korean, where the app's own screens say
// the same things; `localized` and `useText` below take them as they are
export { text as firstRunText } from './components/setup/first-run.text'
export { text as partsText } from './components/setup/parts.text'
export { text as recapPageText } from './components/you/recap-page.text'
export { text as runListText } from './components/pace/run-list.text'
export { text as sessionNewText } from './components/sessions/session-new.text'
export { text as sessionPageText } from './components/sessions/session-page.text'
export { text as sessionsPageText } from './components/sessions/sessions-page.text'
export { text as settingsPageText } from './components/settings/settings-page.text'
export { text as sidebarText } from './components/sidebar.text'
export { text as taskGroupText } from './components/tasks/task-group.text'
export { text as taskRowText } from './components/tasks/task-row.text'
export { text as tasksPageText } from './components/tasks/tasks-page.text'
export { text as todayText } from './components/tasks/today.text'

// The primitives the Mac's screens are built with, so a control on the device
// is the control on the Mac; the motion ones are its one language for a
// screen giving way to the next, a row settling out, a pill sliding to the
// tab chosen (their patterns are in motion.css)
export { Button } from './components/ui/button'
export {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './components/ui/collapsible'
export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './components/ui/dropdown-menu'
export { Input } from './components/ui/input'
export {
  Placeholder,
  Swap,
  motionItem,
  useIndicator,
  useListMotion,
  usePresence,
} from './components/ui/motion'
export type { ListEntry } from './components/ui/motion'
export { TooltipProvider } from './components/ui/tooltip'

// The app's own helpers: class names, the hash route, the Mac's dates and
// numbers, its Today lines, this device's theme, the language the screens
// speak, and Pace's state as the Mac tells it
export { LanguageProvider, useLanguage, useLocale, useText } from './lib/i18n'
export {
  daysAgo,
  formatClock,
  formatDayGroup,
  formatRelative,
} from './lib/format'
export { daysSince, todayLines } from './lib/today'
export type { TodayLine } from './lib/today'
export { recapText, type CopyFormat, useRecap } from './lib/recap'
export { ACCENTS, ThemeProvider, useTheme } from './lib/theme'
export type { Accent, ThemeMode } from './lib/theme'
export { useSupervisor } from './lib/desktop'
// Your areas as the Mac has them, which New task offers as its projects
export { useYou } from './lib/you'
export { cn, go } from './lib/utils'

// The Mac's own code the device speaks with: what people asked and what they
// said they would do, as the Mac lists it (the same buildView the Mac's Todo
// runs), where a task stands and the tab and order it is listed in, which
// area it falls in, the settings the Mac's Settings screen holds, and the
// device's side of the channel — these hold no file access, so they run on
// the device as they do on the Mac
export { buildView, viewOf } from '@src/tasks/view'
export {
  RECENT_SESSION_MS,
  cleanStages,
  stageOf,
  stagesOf,
} from '@src/tasks/stage'
export type { StageRecord, StageRecords, TaskStage } from '@src/tasks/stage'
export { sortForTab, tabOf } from '@src/tasks/tabs'
export type { TodoTab } from '@src/tasks/tabs'
export {
  ADDED_BY_YOU,
  LOCAL,
  SOURCES,
  sourceOf,
  sourceNames,
} from '@src/tasks/sources'
export type { MessageRef, Source } from '@src/tasks/sources'
export { CLI_NAMES, OWN_CLIS, aiSetUp, isOwnCli } from '@src/tasks/own-ai'
export type { OwnCli } from '@src/tasks/own-ai'
// What your AI filled in a task you added, as the Mac's row says it
export {
  FILLED_SHOWN_MS,
  isFillUpdate,
  standingFill,
  wasFilled,
} from '@src/tasks/filled'
export type {
  DismissReason,
  Task,
  TaskActivity,
  TaskDecision,
  TaskField,
  TaskKind,
  TaskSource,
  TaskStatus,
  TaskUpdate,
  TaskView,
  TasksFile,
  TasksView,
  WorkEntry,
  WorkTool,
} from '@src/tasks/types'
export { taskArea } from '@src/you/task-area'
// Groups of tasks, from what the Mac sends (src/tasks/bundle-view.ts): the
// groups and your AI's suggestion as the Mac's Todo lists and words them
export { bundleOf, bundlesOf, cleanBundles } from '@src/tasks/bundle-view'
export type {
  BundleRecords,
  BundleSuggestion,
  BundlesView,
  TaskBundle,
} from '@src/tasks/bundle-view'
export { groupFacts, itemKey, listItems } from './lib/todo-list'
export type { GroupFacts, TodoItem } from './lib/todo-list'
// A session's page as the Mac answers it: the phone's bar takes its title
// (the list's, before the page has it) and its More (ending one run here)
export type { SessionTalk, SessionsView } from '@src/sessions/types'
export { useSessionActions } from './lib/sessions'
// New task's project: guessed from its words, or one you pick
export { areaChoices, guessArea } from '@src/you/guess'
export type { AreaChoice, AreaGuess } from '@src/you/guess'
// The run history's kinds and states, which the phone filters its run list by
export type { RunKind, RunStatus } from '@history/types'
export type {
  AreaView,
  RecapPeriod,
  RecapView,
  TaskArea,
  YouView,
} from '@src/you/types'
export {
  SETTING_FIELDS,
  SETTING_GROUPS,
  SETTING_SECTIONS,
  settingSections,
} from '@src/settings/fields'
export type { SettingField, SettingSection } from '@src/settings/fields'

// The desktop bridge (window.pacenoteDesktop) the screens call, which the
// app's bridge.ts answers as the Mac's preload does
export type { DesktopBridge, TodoListView } from '@src/desktop-bridge'

// The channel as the Mac keeps it (src/macs/channel.ts on the wire): the asks
// a device may make, which are these and no others, and the answer it gets
export {
  API_ASK,
  DEVICE_ASKS,
  DEVICE_CHANGES,
  DEVICE_READS,
  argsFromDevice,
  isDeviceAsk,
  valueForDevice,
} from '@src/macs/asks'
export type { AskMessage, AnswerMessage, DeviceAsk } from '@src/macs/asks'

// Both languages, as the app follows the device's own
export {
  LOCALES,
  LOCALE_NAMES,
  LOCALE_TAGS,
  getLocale,
  isLocale,
  localized,
  pickLocale,
  setLocale,
} from '@src/i18n/locale'
export type { Locale } from '@src/i18n/locale'
export { josa } from '@src/i18n/korean'
