import type {
  LoginItemState,
  SupervisorState,
  UpdateState,
} from './runtime/types.js'
import type {
  HubAdminAct,
  HubAdminView,
  HubInstallState,
  HubPerson,
  HubTeam,
  HubUser,
  PairStartResponse,
  PairStatus,
} from './hub/protocol.js'
import type {
  SettingsChanges,
  SettingsIssue,
  SettingsView,
} from './settings/fields.js'
import type { SlackCheckItem } from './messengers/slack/check.js'
import type { ServerCheck } from './pace/mcp-relay.js'
import type { FoundOnMac } from './settings/found.js'
import type {
  K8sAccount,
  K8sConnected,
  K8sContextCheck,
} from './sandbox/k8s-account.js'
import type {
  McpServerCandidate,
  McpServerDraft,
  McpServerIssue,
  McpServerView,
} from './settings/mcp-servers.js'
import type { LanguagePreference, LanguageState } from './i18n/locale.js'
import type {
  ClaimedUser,
  CliCheck,
  SetupStep,
  SetupView,
} from './settings/setup.js'
import type { OwnAiNow, OwnAiView, OwnCli } from './tasks/own-ai.js'
import type { BundlesView } from './tasks/bundle-view.js'
import type { StageRecord, StageRecords } from './tasks/stage.js'
import type { FromMacMode, FromMacState, MacsView } from './macs/types.js'
import type {
  SkillDetail,
  SkillDraft,
  SkillFeedback,
  SkillTune,
  SkillPlace,
  SkillScope,
  SkillState,
  SkillsView,
  SkillTool,
  SkillUses,
} from './skills/types.js'
import type {
  CollectionRecord,
  CollectOutcome,
  FolderCheck,
  RepoFolderRow,
  SessionItem,
  SlackYou,
  TaskDecision,
  Proposal,
  TaskDetail,
  TaskTrend,
  TasksCollect,
  TasksView,
  WorkEntry,
  WorkTool,
} from './tasks/types.js'
import type { TasksLive } from './tasks/types.js'
import type { AreaNoteDraft, TaskArea, YouView } from './you/types.js'
import type { RecapPeriod, RecapView } from './you/types.js'
import type { SessionMessage } from './sessions/images.js'
import type {
  CodexMode,
  MacSessions,
  NewSessionDraft,
  NewSessionStart,
  SessionMode,
  SessionsView,
  SessionLive,
  SessionTalk,
  SessionTools,
  SessionWrapDraft,
  SessionWrapUp,
} from './sessions/types.js'
import type {
  McpClientId,
  McpClientStatus,
  McpLaunch,
} from './history/mcp-clients.js'
import type {
  AllowlistIssue,
  LoginResult,
  SandboxJob,
  SandboxJobKind,
  SandboxStatus,
} from './sandbox/types.js'

/**
 * How AI tools launch Pacenote's MCP server (settings.historyMcp). ready: the
 * bundled server exists (dev runs need pnpm bundle)
 */
export interface HistoryMcpLaunch extends McpLaunch {
  ready: boolean
}

/** Todo's list (tasks.list): the tasks, and what Todo shows with them */
export interface TodoListView extends TasksView {
  settings: {
    on: boolean
    dms: boolean
    exclude: string[]
    /** Where code tasks continue */
    cli: WorkTool
    /** The tools a code task can continue in here */
    tools: WorkTool[]
    /** Where each tool's sessions open: its app or a terminal */
    opensIn: Record<WorkTool, 'app' | 'terminal'>
  }
  collect: TasksCollect
  /** Pacenote's own work: the CLI chosen, and what each last did */
  ai: OwnAiNow
  /**
   * false: no AI was set up for Pacenote's own work yet, and none
   * ever collected here (aiSetUp in src/tasks/own-ai.ts)
   */
  aiSet?: boolean
  /** The last 7 days' collections, newest first */
  collections: CollectionRecord[]
  /** Each open task's latest session: its tool and last activity */
  working: Record<string, { tool: WorkTool; at: string }>
  /** The stages you set for open tasks: started, waiting */
  stages: StageRecords
  /** Open tasks whose quiet session says they look done */
  proposals: Record<string, Proposal>
  /** User groups that mean you (Settings), and ones you said not */
  groups: { yours: string[]; notYours: string[] }
  /** The area each task is in, for those in one (src/you) */
  areas: Record<string, TaskArea>
  /**
   * The tasks your AI is filling in now (desktop's filler.ts);
   * none from a Mac before 0.6.24
   */
  filling?: string[]
  /**
   * Groups of tasks that are one piece of work, your AI's suggestion, and
   * the groups it fills in now (src/tasks/bundles.ts); none from a Mac
   * before 0.6.41
   */
  bundles?: BundlesView & {
    filling: string[]
    /** Settings > Pacenote's own work > Group similar tasks */
    on: boolean
  }
}

/**
 * The desktop bridge: what the Mac's screens (apps/web) may ask the app, as
 * window.pacenoteDesktop. The desktop app's preload makes it (it satisfies
 * this type), and a device of yours (the iPhone, iPad and Android app) makes
 * its own, asking its Mac for what these calls return (src/macs/asks.ts says
 * which). History queries are not here: they go through pacenote://app/api.
 */
export interface DesktopBridge {
  /**
   * On a device of yours: the Mac whose screens these are. What stays on
   * that Mac (its secrets, folders, Finder) is left to it.
   */
  remote?: { mac: string }
  platform: string
  /**
   * The radius macOS rounds the window's corners with (0 for square ones), so
   * a sheet in them can be concentric with them
   */
  windowCorners?: number
  /**
   * Runs from the repository (Pacenote Dev) rather than the installed app
   */
  dev?: boolean
  /** The app's language: the one chosen in Settings, or macOS's */
  language: {
    initial: LanguageState
    set(preference: LanguagePreference): Promise<LanguageState>
    /** The language set, from here or elsewhere */
    onChanged(callback: (state: LanguageState) => void): () => void
  }
  /** Writes a screen's render error to the app's log */
  reportError(report: { message: string; stack?: string }): Promise<void>
  /** Diagnostics text for a bug report, secrets taken out */
  diagnostics(): Promise<string | null>
  /** A newer Pacenote, when there is one */
  updates: {
    state(): Promise<UpdateState | null>
    onChange(callback: (state: UpdateState) => void): () => void
  }
  /** macOS full screen, where the window's traffic lights hide */
  fullScreen: {
    get(): Promise<boolean>
    onChange(callback: (on: boolean) => void): () => void
  }
  /** Opening the app when you log in */
  loginItem: {
    get(): Promise<LoginItemState | null>
    set(on: boolean): Promise<LoginItemState | null>
    openSystemSettings(): Promise<void>
  }
  bot: {
    state(): Promise<SupervisorState | null>
    start(): Promise<void>
    stop(): Promise<void>
    restart(rebuild?: boolean): Promise<void>
    setAutoStart(value: boolean): Promise<void>
    /** With Pace off: turns it on, its setup open where it got to */
    setUp(): Promise<void>
    openLogs(): Promise<void>
    onChange(callback: (state: SupervisorState) => void): () => void
  }
  /** The screen the window opens on, and whether you were told */
  landing: {
    get(): Promise<{ landing: 'tasks' | 'overview'; told: boolean } | null>
    set(patch: { landing?: 'tasks' | 'overview'; told?: true }): Promise<void>
  }
  settings: {
    get(): Promise<SettingsView | null>
    validate(changes: SettingsChanges): Promise<SettingsIssue[]>
    checkSlack(changes: SettingsChanges): Promise<SlackCheckItem[]>
    save(
      changes: SettingsChanges,
      restart?: boolean
    ): Promise<{ issues: SettingsIssue[]; restarted: boolean }>
    revealFile(): Promise<void>
    openDataDir(): Promise<void>
    /** How AI tools launch Pacenote's MCP server */
    historyMcp(): Promise<HistoryMcpLaunch | undefined>
    /**
     * Names on this Mac to pick in Tools (src/settings/found.ts), with
     * the owners of workFolder's repositories; fresh looks again
     */
    found(workFolder?: string, fresh?: boolean): Promise<FoundOnMac>
    /**
     * Settings > Tools > Kubernetes' steps, with kubectl on this Mac
     * (apps/desktop/src/k8s-setup.ts)
     */
    k8s: {
      /** Each context's read-only account, and whether you may make it */
      check(contexts: string[], account: K8sAccount): Promise<K8sContextCheck[]>
      /** Makes the account in a cluster, then waits for its token */
      create(context: string, account: K8sAccount): Promise<K8sContextCheck>
      /** What the broker's kubeconfig can do, asked with its tokens */
      connected(): Promise<K8sConnected>
    }
  }
  /** Your tasks (src/tasks) */
  tasks: {
    list(): Promise<TodoListView | null>
    /** What you handled over the last 14 days; null with Todo off */
    trend(): Promise<TaskTrend | null>
    /** What AI tools are doing with your tasks now; null with Todo off */
    live(): Promise<TasksLive | null>
    /** Calls back when a task file changes on disk; returns the stop */
    onChanged(callback: () => void): () => void
    decide(id: string, decision: Omit<TaskDecision, 'at'> | null): Promise<void>
    /** In progress, waiting on someone else, or back to open */
    stage(id: string, stage: StageRecord['stage']): Promise<void>
    /**
     * Adds a task of your own, in a repository's project or none, due
     * when you say ("Friday")
     */
    add(
      title: string,
      repo?: string,
      due?: string,
      /** The repo was guessed from its words: your AI may change it */
      guessed?: boolean
    ): Promise<
      | {
          id?: string
          error?: string
          /** Your AI fills it in next (a Mac from 0.6.24) */
          filling?: boolean
        }
      | undefined
    >
    /** Undo of what your AI filled in a task you added */
    takeBackFill(id: string): Promise<{ error?: string } | undefined>
    /** A task you added is not the one it looks like: asked no more */
    keepBoth(id: string): Promise<{ error?: string } | undefined>
    /**
     * Groups tasks as one piece of work: into the group one of them is in,
     * or the one given, else a new one, which your AI then fills in.
     * Optional: a device or a Mac before 0.6.41 has no groups.
     */
    bundle?(
      taskIds: string[],
      into?: string
    ): Promise<{ id?: string; error?: string } | undefined>
    /**
     * Makes tasks a plan (board V5): grouped, as steps in order across
     * projects, each after the steps it waits for (by task id; left out:
     * the step before it). Optional: a Mac before plans has none.
     */
    plan?(
      title: string,
      steps: { task: string; after?: string[] }[]
    ): Promise<{ id?: string; error?: string } | undefined>
    /** A plan's switch: its next step starts by itself when you wrap one up */
    planChain?(id: string, on: boolean): Promise<void>
    /** Your answer to your AI's suggestion: Group them, or Not one piece */
    answerBundle?(id: string, yes: boolean): Promise<void>
    /** Moves a task out of its group; a group left with one task ends */
    moveOutOfBundle?(id: string, taskId: string): Promise<void>
    /** Ungroups: its tasks stand alone, not suggested together again */
    ungroupBundle?(id: string): Promise<void>
    /** Undo of what your AI filled a group in with */
    takeBackBundleFill?(id: string): Promise<void>
    /** Fill again: your AI fills the group in once more */
    fillBundleAgain?(id: string): Promise<{ error?: string } | undefined>
    /** Done all: what you did, written by your AI for you to edit */
    wrapUpBundle?(
      id: string
    ): Promise<{ text?: string; by?: string; error?: string } | undefined>
    /** Done all: the group's open tasks done, what you did kept once */
    doneBundle?(
      id: string,
      wrap: string
    ): Promise<{ done?: number; error?: string } | undefined>
    leaveOut(label: string): Promise<SettingsIssue[]>
    /**
     * Runs a collection (the AI chosen, Slack read only) and waits for it
     */
    collect(): Promise<CollectOutcome | undefined>
    stopCollect(): Promise<void>
    /**
     * Opens claude auth login (or codex login) in your terminal, for
     * Pacenote's own work
     */
    signIn(cli?: OwnCli): Promise<{ error?: string } | undefined>
    /** A task with what came before it and its work log */
    detail(id: string): Promise<TaskDetail | null>
    /** A task that looks done: close it with how it ended, or not yet */
    answerProposal(
      id: string,
      answer: 'close' | 'not-yet'
    ): Promise<{ error?: string } | undefined>
    /** Keeps a thing left after a task as a task of its own */
    keepLeft(
      id: string,
      text: string
    ): Promise<{ id?: string; error?: string } | undefined>
    /** Who you are in Slack, as Collect now last looked you up */
    you(): Promise<SlackYou | null>
    /**
     * Whether a user group means you: yes adds it to Settings and keeps
     * its Maybes as tasks; no is not asked again
     */
    answerGroup(
      group: string,
      yours: boolean
    ): Promise<{ kept?: number; error?: string } | undefined>
    /** A session that looked like a task's work: it is, or it is not */
    answerSuggestion(entryId: string, yes: boolean): Promise<void>
    /** Where a task may open on this Mac, likeliest first */
    folders(id: string): Promise<FolderCheck[]>
    /** Asks for a folder, and checks it against the repository */
    chooseFolder(repo?: string): Promise<FolderCheck | undefined>
    /** Each repository's folder (tasks-repos.json) */
    repos(): Promise<Record<string, string>>
    /** The repositories you work in, and where each one's tasks open */
    repoRows(): Promise<RepoFolderRow[]>
    /** Whether the Claude app and the Codex app are on this Mac */
    apps(): Promise<Record<WorkTool, boolean> | null>
    setRepo(repo: string, folder?: string): Promise<Record<string, string>>
    /**
     * Opens a session for the task in the folder: in a terminal, or in the
     * tool's desktop app with a note on what to do there
     */
    continueIn(
      id: string,
      how: { tool: WorkTool; folder: string }
    ): Promise<{ entry?: WorkEntry; error?: string; note?: string } | undefined>
    /** Opens a session again, to continue it */
    resume(entryId: string): Promise<{ error?: string } | undefined>
    /**
     * A new session Pacenote runs for the task, before you start it: its
     * first message and folder; null for a task not open. With a group the
     * task is in (a Mac from 0.6.41): the message carries all its tasks.
     */
    newSession(id: string, group?: string): Promise<NewSessionDraft | null>
    /** Has Claude Code draft a reply from the thread, read only */
    draft(
      id: string
    ): Promise<{ entry?: WorkEntry; error?: string } | undefined>
    /** Copies the reply and opens the thread; nothing is sent */
    copyReply(id: string, text: string): Promise<{ error?: string } | undefined>
    /** A session's own log, read when you open it */
    sessionLog(
      entryId: string
    ): Promise<{ items?: SessionItem[]; error?: string } | undefined>
  }
  /**
   * Settings > Devices (src/macs): your other Macs, and where Pace answers
   */
  macs: {
    view(): Promise<MacsView | null>
    /** Pace answers on this Mac from now */
    answerHere(): Promise<void>
    follow(on: boolean): Promise<MacsView | null>
    /** false for an address that is not one */
    addAddress(address: string): Promise<boolean>
    removeAddress(address: string): Promise<void>
    /** Stop following to that Mac */
    ignore(id: string): Promise<void>
    /** A device of yours: none of your Macs lets it in again */
    removeDevice(id: string): Promise<void>
    /** Add a device: waits 10 minutes; false without your own Slack app */
    addStart(): Promise<boolean>
    addStop(): Promise<void>
    /**
     * Sends the new Mac your Slack app, who Pace answers, Todo settings;
     * a device, a key of its own
     */
    addAllow(): Promise<void>
    /** Not this one */
    addDecline(): Promise<void>
    /** Done with what Add a device says */
    addClose(): Promise<void>
    /** System Settings > Privacy & Security > Local Network */
    openPrivacy(): Promise<void>
    onChange(callback: (view: MacsView) => void): () => void
  }
  /** Pacenote's own work: the CLIs that do it (Settings > Todo) */
  ai: {
    /** Each CLI checked on this Mac, with what it last did */
    state(): Promise<OwnAiView | null>
    /** The CLI chosen and what each last did, without checking them */
    now(): Promise<OwnAiNow | null>
  }
  /**
   * You (src/you): where you contribute, from your tasks and sessions.
   * Each fix returns you counted again with it.
   */
  you: {
    get(): Promise<YouView | null>
    /** The areas look right, or you finished fixing them */
    confirm(): Promise<YouView | null>
    rename(id: string, name: string): Promise<YouView | null>
    /** Takes a part (by its key, "repo:ashon/payments") out of an area */
    takeOut(id: string, part: string): Promise<YouView | null>
    /** Puts an area into another, which keeps its name */
    merge(id: string, into: string): Promise<YouView | null>
    /** Not yours anymore, or yours again */
    leave(id: string, left: boolean): Promise<YouView | null>
    /** Keeps an area's note as written; an empty one clears it */
    note(id: string, note: AreaNoteDraft): Promise<YouView | null>
    /** Takes Pace's last change to an area's note back */
    undoNote?(id: string): Promise<YouView | null>
  }
  /**
   * Skills (src/skills): the skills Pacenote keeps, linked into Claude Code,
   * Codex and opencode, and your own it could copy in. Window only; each
   * change answers the view again, or { error } in the app's language.
   */
  skills?: {
    list(): Promise<SkillsView | { error: string }>
    get(name: string): Promise<SkillDetail | { error: string }>
    /**
     * A new skill by hand: text is SKILL.md's body (Pacenote writes the
     * frontmatter from name and description). It starts as a draft.
     */
    create(draft: {
      name: string
      description: string
      text: string
      scope: SkillScope
    }): Promise<SkillsView | { error: string }>
    /** Links a skill for a tool at a place, and keeps it in use */
    install(
      name: string,
      tool: SkillTool,
      place: SkillPlace
    ): Promise<SkillsView | { error: string }>
    /** Takes Pacenote's link out (never a skill of yours) */
    uninstall(
      name: string,
      tool: SkillTool,
      place: SkillPlace
    ): Promise<SkillsView | { error: string }>
    /**
     * in-use links it again where it was, resting and deleted take its links
     * out; deleted hides it (why: what you said)
     */
    setState(
      name: string,
      state: SkillState,
      why?: string
    ): Promise<SkillsView | { error: string }>
    /** Keeps SKILL.md as written: a new version, the last one kept for undo */
    edit(name: string, text: string): Promise<SkillDetail | { error: string }>
    /** Goes back to an earlier version (as a new one) */
    revert(
      name: string,
      version: number
    ): Promise<SkillDetail | { error: string }>
    /** Copies a skill of yours in (FoundSkill.path); yours stays as it is */
    import(path: string): Promise<SkillsView | { error: string }>
    /** Links again what is missing or broken */
    repair(name: string): Promise<SkillsView | { error: string }>
    // A week's Repeated work (RecapView.repeated): id is RepeatedWork.id
    /**
     * Marks a task or session of its evidence as other work (back: takes the
     * mark back); with fewer than three tasks left it is no longer suggested
     */
    differentWork(
      id: string,
      ref: { task: string } | { session: string },
      back?: boolean
    ): Promise<RecapView | { error: string }>
    /** Don't ask again: the pattern is never suggested again */
    dismiss(id: string): Promise<RecapView | { error: string }>
    /**
     * Your AI's draft of a skill from it: the one kept, at once, unless again
     * (it may take a minute or two)
     */
    draft(id: string, again?: boolean): Promise<SkillDraft | { error: string }>
    /**
     * Saves the draft as you left it: a draft skill, linked nowhere yet;
     * text is the whole SKILL.md
     */
    saveDraft(
      id: string,
      draft: {
        name: string
        description: string
        text: string
        scope: SkillScope
      }
    ): Promise<SkillsView | { error: string }>
    /**
     * How sessions used a skill, newest first, and a line summing it up
     * (H9); reads your sessions over first
     */
    uses(name: string): Promise<SkillUses | { error: string }>
    /**
     * What you said of the skills a session (tool:id) used (H15), for one
     * with no task to wrap up; said again, it replaces it
     */
    feedback(
      session: string,
      items: SkillFeedback[]
    ): Promise<Record<string, never> | { error: string }>
    // The recap's review of your skills (phase 4)
    /**
     * Not now on a look (SkillLook.id): its signal stays quiet until a new
     * session says it; the week's recap again
     */
    notNow(id: string): Promise<RecapView | { error: string }>
    /**
     * Your AI's proposed change to a skill, from how sessions used it: the
     * one kept for its version, at once, unless again (a minute or two)
     */
    tune(
      name: string,
      again?: boolean,
      /** The week whose card asked for it (2026-W51): its why reads it */
      week?: string
    ): Promise<SkillTune | { error: string }>
    /**
     * Saves the change as you left it (text: the whole SKILL.md) as version
     * from + 1; refused when the skill moved past from
     */
    saveTune(
      name: string,
      saved: { from: number; text: string }
    ): Promise<SkillsView | { error: string }>
    /** Keep on a comparison (SkillAfter.id): it is not shown again */
    keepTune(id: string): Promise<RecapView | { error: string }>
  }
  /**
   * Sessions (src/sessions): the Claude Code and Codex sessions on this Mac,
   * read here and sent only to your own devices and your other Macs that ask
   * (src/macs/asks.ts)
   */
  sessions: {
    view(): Promise<SessionsView | null>
    /**
     * The sessions on your other Macs linked to this one, as each shows them
     * (MAC_ASKS). The desktop app's alone: a device shows the Mac it is on.
     */
    others?(): Promise<MacSessions[]>
    /**
     * A session's page on another of your Macs, read from there; null for
     * none
     */
    otherTalk?(mac: string, id: string): Promise<SessionTalk | null>
    /** Opens a session where it runs: its app, claude.ai or its terminal */
    open(id: string): Promise<{ error?: string }>
    /**
     * A session's page: its conversation from its tool's own log, and how
     * Pacenote runs it; null for none
     */
    talk(id: string): Promise<SessionTalk | null>
    /**
     * Opens a file its answer linked (MadeThing's key) in the Mac's app for
     * it, or shows it in Finder. The desktop app's alone: a device shows the
     * file's name.
     */
    openMade?(
      id: string,
      key: string,
      how: 'open' | 'show'
    ): Promise<{ error?: string }>
    /**
     * Sends what you typed, with the images you attached: Pacenote runs it
     * from then on
     */
    send(
      id: string,
      message: string | SessionMessage
    ): Promise<{ error?: string }>
    /**
     * Whether images go with what you send (src/sessions/images.ts): the
     * desktop app's; a device's once its Mac takes them
     */
    attach?: boolean
    /**
     * An image sent with a turn, from the session's log: a data: URL, or null
     */
    image?(id: string, ref: string, index: number): Promise<string | null>
    /**
     * Continues a session open somewhere else in a copy Pacenote runs; the
     * copy's id
     */
    copy(id: string, message: string): Promise<{ id?: string; error?: string }>
    /** Your answer to what it asks; deny's message, why */
    answer(
      id: string,
      ask: string,
      answer: 'allow' | 'always' | 'deny',
      message?: string
    ): Promise<{ error?: string }>
    /** Stops the turn it is on */
    stop(id: string): Promise<{ error?: string }>
    /** Ends its run here: the conversation stays in Claude Code */
    end(id: string): Promise<{ error?: string }>
    /**
     * Closes it (src/sessions/closed.ts): its run here ends, and it shows as
     * ended until it writes again. The desktop app's alone.
     */
    close?(id: string): Promise<{ error?: string }>
    /**
     * For one that is a task's work: your AI's draft of how it ended, what
     * was done and what is left
     */
    wrapDraft?(id: string): Promise<SessionWrapDraft>
    /**
     * Wraps it up: its task closes with what was done, the things left you
     * kept become tasks after it, and it closes unless you keep it open
     */
    wrapUp?(
      id: string,
      how: SessionWrapUp
    ): Promise<{ kept?: number; error?: string }>
    /** How it asks before it acts: Claude Code's modes, or Codex's */
    mode(id: string, mode: SessionMode | CodexMode): Promise<{ error?: string }>
    /**
     * Starts a new session Pacenote runs, Claude Code's or Codex's, in the
     * folder, with its first message (V5): a task's work, for one; its page's
     * id
     */
    start(how: NewSessionStart): Promise<{ id?: string; error?: string }>
    /**
     * Starts Pace on Todo with what you typed (src/pace/todo.ts), for one
     * project when area names it; its page's id. The desktop app's alone.
     */
    pace?(said: string, area?: string): Promise<{ id?: string; error?: string }>
    /**
     * Whether Codex can run a session here, for the new session page (Z1).
     * The desktop app's: a device starts Claude Code sessions until its app
     * asks.
     */
    tools?(): Promise<SessionTools>
    /** A session Pacenote runs changed: its id */
    onChanged(callback: (id: string) => void): () => void
    /**
     * What a session Pacenote runs does this moment, as it writes: its page
     * shows it without asking again
     */
    onLive(
      callback: (change: { id: string; live: SessionLive }) => void
    ): () => void
    /** Links a session to an open task: it is that task's work */
    link(id: string, task: string): Promise<{ error?: string }>
    /** Takes a session off its task: not found for it again */
    unlink(id: string): Promise<{ error?: string }>
    /** A task of your own from a session, with the session as its work */
    makeTask(id: string): Promise<{ task?: string; error?: string }>
  }
  /** Recap (src/you/recap.ts): a day, a week or a month of your work */
  recap: {
    /** A period's recap; the current one without a key */
    get(period: RecapPeriod, key?: string): Promise<RecapView | null>
    /** Has Claude Code write it up, with no tools; the recap with it */
    write(
      period: RecapPeriod,
      key: string
    ): Promise<{ view?: RecapView; error?: string }>
  }
  /**
   * Pacenote's MCP server in Claude Code and Codex. connect adds this
   * app's server (in place of another), disconnect takes it out; both
   * return the tool's status after the change.
   */
  mcp: {
    status(): Promise<McpClientStatus[]>
    connect(id: McpClientId): Promise<McpClientStatus | undefined>
    disconnect(id: McpClientId): Promise<McpClientStatus | undefined>
  }
  /** Team hub pairing. Each call returns { error } instead of throwing. */
  hub: {
    pairStart(url: string): Promise<PairStartResponse | { error: string }>
    pairStatus(): Promise<PairStatus | { error: string }>
    /** start: false leaves Pace stopped (setup starts it after review) */
    pairConfirm(options?: { start?: boolean }): Promise<
      | {
          user: HubUser
          team: HubTeam
          issues: SettingsIssue[]
          started: boolean
        }
      | { error: string }
    >
    pairCancel(): Promise<void>
    disconnect(): Promise<{ issues: SettingsIssue[] } | { error: string }>
    /**
     * For the hub's admins. The error is the hub's code: not_admin for
     * other members, not_found from a hub before 0.6.18
     */
    admin(): Promise<HubAdminView | { error: string }>
    adminAct(act: HubAdminAct): Promise<HubAdminView | { error: string }>
    people(words: string): Promise<HubPerson[] | { error: string }>
    /**
     * The command that installs a hub on a server (deploy/hub/install.sh),
     * then the wait for it. switchHere: Pace switches to the hub once it
     * answers; otherwise this Mac pairs with a code.
     */
    installCommand(input: {
      url: string
      allow: string
      lang: 'en' | 'ko'
      switchHere: boolean
    }): Promise<HubInstallState | { error: string }>
    installState(): Promise<HubInstallState>
    /** Waits again for the same command, after giving up */
    installWait(): Promise<HubInstallState>
    installCancel(): Promise<void>
    onInstall(callback: (state: HubInstallState) => void): () => void
    /** The hub a pacenote:// link named, once */
    takeLink(): Promise<string | null>
    onLinked(callback: () => void): () => void
  }
  /** The first-run wizard. Calls that can fail return { error }. */
  setup: {
    state(): Promise<SetupView | null>
    save(patch: {
      step?: SetupStep
      slack?: 'hub' | 'app'
      me?: { id: string; name: string } | null
      answerSince?: string
      /** true ends setup; false opens it again */
      finished?: boolean
    }): Promise<SetupView | null>
    /** The CLIs on this Mac, and whether it runs the built-in sandbox */
    detect(): Promise<{
      cli: Record<'claude' | 'codex', CliCheck>
      sandbox: { unsupported?: string }
    } | null>
    /** Listens on your own Slack app for "@Pace it's me" */
    claimStart(): Promise<{ ok: true } | { error: string }>
    /** Connect to your other Mac, as far as it got */
    macState(): Promise<FromMacState | null>
    /**
     * Looks for a Mac waiting in Add a device on this network. mode: what it
     * takes this time (FromMacMode), Pace's by default
     */
    macLook(mode?: FromMacMode): Promise<void>
    macConnect(
      target: { instance: string } | { address: string }
    ): Promise<void>
    macCancel(): Promise<void>
    onMacChanged(callback: (state: FromMacState) => void): () => void
    /** Lets the person who mentioned Pace ask it, and stops listening */
    claimConfirm(
      user: ClaimedUser
    ): Promise<{ issues: SettingsIssue[] } | { error: string }>
    claimStop(): Promise<void>
    onClaim(callback: (user: ClaimedUser) => void): () => void
    /** Listening stopped on its own: Pace started, here or elsewhere */
    onClaimEnded(callback: (message: string) => void): () => void
  }
  sandbox: {
    status(): Promise<SandboxStatus | null>
    job(): Promise<SandboxJob | null>
    run(kind: SandboxJobKind): Promise<{ job?: SandboxJob; error?: string }>
    saveAllowlist(domains: string[]): Promise<AllowlistIssue[]>
    /**
     * Signs the sandbox's CLI in, inside a VM: its link (and code) come
     * through onLoginPrompt, and it resolves once it signed in or stopped
     */
    login(cli: 'claude' | 'codex'): Promise<LoginResult>
    /** Claude: the code its page showed */
    loginCode(code: string): Promise<void>
    cancelLogin(): Promise<void>
    signOut(cli: 'claude' | 'codex'): Promise<void>
    onLoginPrompt(
      callback: (prompt: {
        url: string
        code?: string
        paste?: boolean
      }) => void
    ): () => void
    onJob(callback: (job: SandboxJob) => void): () => void
  }
  /** The MCP servers Pace may use (Settings > Tools) */
  servers: {
    list(): Promise<
      | { servers: McpServerView[]; found: McpServerCandidate[] }
      | { error: string }
    >
    /** Adds a server, or saves the one named previous */
    save(
      draft: McpServerDraft,
      previous?: string
    ): Promise<{ issues: McpServerIssue[] } | { error: string }>
    /** Adds one found in an AI tool, with the headers it lacks */
    addFound(
      url: string,
      name: string,
      headers: Record<string, string>
    ): Promise<{ issues: McpServerIssue[] } | { error: string }>
    remove(name: string): Promise<void>
    /** Connects once and lists its tools */
    check(
      draft: McpServerDraft,
      previous?: string
    ): Promise<ServerCheck | { error: string }>
  }
}
