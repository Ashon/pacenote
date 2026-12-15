import type { Switch } from '../tasks/own-ai.js'
/**
 * Skills: work you repeat, written down once as a skill (a folder with a
 * SKILL.md) that Claude Code, Codex and opencode load. Pacenote keeps the
 * original in its data folder (skills/<name>) and links it into each tool's
 * skills folder, for all your work or for an area's repositories. These are
 * the shapes the desktop app, the screen and the MCP server share.
 */

/** The tools that load skills */
export type SkillTool = 'claude' | 'codex' | 'opencode'

export const SKILL_TOOLS: readonly SkillTool[] = ['claude', 'codex', 'opencode']

/**
 * Where a skill applies: all your work (each tool's own skills folder), or an
 * area's repositories (the skills folder in each repository's folder)
 */
export type SkillScope =
  | { kind: 'all' }
  | {
      kind: 'area'
      /** The area's id in you.json */
      area: string
      /** Its repositories as owner/name */
      repos: string[]
    }

/** Where a skill came from */
export type SkillOrigin =
  | {
      kind: 'recap'
      /** The week's key, as recaps use it */
      week: string
      tasks: string[]
      sessions: { tool: SkillTool; session: string }[]
    }
  /** Copied from a skill of yours: the folder it was copied from */
  | { kind: 'imported'; from: string }
  | { kind: 'manual' }

/**
 * draft: not linked anywhere yet; in-use: linked; resting: kept but its
 * links taken out; deleted: links taken out and hidden, its folder kept for
 * undo
 */
export type SkillState = 'draft' | 'in-use' | 'resting' | 'deleted'

/** Where a link goes: the tool's own folder, or one repository's */
export type SkillPlace = { kind: 'user' } | { kind: 'repo'; repo: string }

/** A link Pacenote made: the skill's folder linked into a tool's folder */
export interface SkillInstall {
  tool: SkillTool
  place: SkillPlace
  /** The link's path */
  path: string
  at: string
}

/** One version of a skill, for undo */
export interface SkillVersion {
  version: number
  at: string
  by: 'you' | 'pace'
  why?: string
}

/** A skill as skills.json keeps it */
export interface SkillRecord {
  /** Its folder's name and the name the tools see: a-z, 0-9 and - */
  name: string
  description: string
  scope: SkillScope
  origin: SkillOrigin
  createdAt: string
  updatedAt: string
  /** The version SKILL.md is at; earlier ones in skills/.history/<name> */
  version: number
  history: SkillVersion[]
  state: SkillState
  deletedAt?: string
  deletedWhy?: string
  installs: SkillInstall[]
}

export interface SkillsFile {
  version: 1
  skills: SkillRecord[]
}

/**
 * How a place stands for a tool:
 * linked: our link is there and works;
 * via-claude: opencode loads it through Claude Code's link (no own link);
 * missing: should be linked (in use) but is not;
 * broken: our link is there but its folder is gone or moved;
 * taken: something of yours with that name is there, so nothing is linked;
 * no-folder: the repository has no folder on this Mac;
 * no-tool: the tool is not on this Mac;
 * off: not linked, as asked
 */
export type SkillHealth =
  | 'linked'
  | 'via-claude'
  | 'missing'
  | 'broken'
  | 'taken'
  | 'no-folder'
  | 'no-tool'
  | 'off'

export interface SkillPlaceView {
  tool: SkillTool
  place: SkillPlace
  /** Where its link goes (or would go), when there is a folder */
  path?: string
  health: SkillHealth
}

/** A skill as the screen shows it */
export interface SkillView extends SkillRecord {
  /** The area's name, for an area's skill */
  areaName?: string
  /** Each tool at each place the scope covers */
  places: SkillPlaceView[]
  /** Sessions that used it in the last 30 days (src/skills/uses.ts) */
  uses30: number
  /** A change your AI proposed, kept for its version (review.ts) */
  tune?: { why: string }
}

/** A tool on this Mac and its own skills folder */
export interface SkillToolView {
  tool: SkillTool
  installed: boolean
  /** Its skills folder for all your work */
  userDir: string
}

/** A skill of yours (not Pacenote's) found in a tool's skills folder */
export interface FoundSkill {
  name: string
  description: string
  /** Its folder */
  path: string
  tool: SkillTool
  /** user: the tool's own folder; else the repository (owner/name) */
  repo?: string
  /** Pacenote already keeps a skill by this name */
  kept: boolean
}

export interface SkillsView {
  skills: SkillView[]
  tools: SkillToolView[]
  /** Your own skills Pacenote could copy in */
  found: FoundSkill[]
  at: string
}

/** A skill with its SKILL.md, for the detail sheet */
export interface SkillDetail {
  skill: SkillView
  /** SKILL.md as it is now */
  text: string
}

/** The name rule the tools share: lower-case letters, digits and -, ≤ 64 */
export const SKILL_NAME = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/

// Repeated work: what a week's recap suggests making a skill of (phase 2,
// src/skills/repeats.ts)

/** A session among a repeat's evidence */
export interface RepeatedSession {
  tool: 'claude' | 'codex'
  /** The tool's session id */
  id: string
  title: string
  at: string
  minutes?: number
  /** You said it is other work: out of the evidence, still shown to undo */
  different: boolean
  /** What it did, in order; shared: most of the repeat's sessions did it */
  steps: { label: string; shared: boolean }[]
}

/** A task among a repeat's evidence */
export interface RepeatedTask {
  id: string
  title: string
  /** When it was done, or last worked on */
  at: string
  outcome?: string
  different: boolean
  /**
   * Not a task: a session linked to none, standing for one. Its id is
   * session:<tool>:<id>, its title what you asked it first, and it has that
   * one session
   */
  alone?: true
  sessions: RepeatedSession[]
}

/** Work done three times or more in two weeks, the same way */
export interface RepeatedWork {
  /** The pattern's key: what Don't ask again remembers */
  id: string
  /** What the work is, from its tasks' titles */
  title: string
  area?: { id: string; name: string }
  /** The tasks still counted (not marked different) */
  times: number
  /** Over how many days it was looked for */
  days: number
  /** The steps each time shared, as one line */
  steps: string
  tasks: RepeatedTask[]
}

/** What a week's look for repeated work went over, for when it found none */
export interface RepeatLook {
  /** Over how many days */
  days: number
  /** Tasks with a Claude Code or Codex session in those days */
  tasks: number
  /** Their sessions */
  sessions: number
  /** Sessions linked to no task, looked at too */
  alone: number
  /** The most found alike in one place, and how many a suggestion needs */
  closest: number
  needed: number
  /**
   * Why nothing is suggested, when nothing is: too little work to look at
   * (few), none alike enough (unlike), or what was alike you dismissed or
   * made a skill of (skipped)
   */
  why?: 'few' | 'unlike' | 'skipped'
  /** When it looked */
  at: string
}

/** Something the draft writer took out of a draft */
export interface TakenOut {
  text: string
  kind: 'person' | 'channel' | 'host' | 'url' | 'email' | 'token'
  /** Its line in the draft's text, from 1 */
  line: number
  /** What stands in its place in the text */
  placeholder: string
}

/** A skill your AI drafted from a repeat, until you save it */
export interface SkillDraft {
  name: string
  description: string
  /** The whole SKILL.md */
  text: string
  /** The CLI that wrote it */
  by: string
  /** The CLI chosen could not, so another wrote it */
  switched?: Switch
  scope: SkillScope
  /** Where each line of the text came from (lines with none: Pacenote's) */
  lines: {
    line: number
    from: string
    /** It named sources, none of them the sessions given: from says so */
    unsourced?: true
  }[]
  takenOut: TakenOut[]
  origin: SkillOrigin
  at: string
}

// Skills in sessions: offered as a session starts, how each session used
// them, and what you said of it (phase 3, src/skills/offer.ts, uses.ts)

/** A skill that fits a task, offered as its session starts */
export interface OfferedSkill {
  name: string
  description: string
  version: number
  /** Why it fits, in a line */
  why: string
  /** Sessions that used it in the last 30 days */
  uses30: number
  /** The tools it is installed for here (opencode through Claude Code's) */
  tools: SkillTool[]
}

/** How a session used one of your skills */
export interface SessionSkill {
  name: string
  /** Its version at the time, when known */
  version?: number
  /** The session loaded it (or you typed /name) */
  invoked: boolean
  /** Pacenote named it in the session's first message */
  offered: boolean
  /** Its steps the session did, of those Pacenote can check (commands) */
  followed: number
  total: number
  skipped: { step: number; label: string }[]
  /** What you asked for after it ran: candidate steps for its next version */
  added: string[]
}

/** What you said of a skill at a session's Wrap up */
export interface SkillFeedback {
  skill: string
  helped: boolean
  note?: string
  /** Candidate steps you kept for its next version (not applied) */
  keep: string[]
}

/** One session's use of a skill, for its detail */
export interface SkillUseRow {
  session: { tool: SkillTool; id: string }
  at: string
  task?: { id: string; title: string }
  version?: number
  invoked: boolean
  offered: boolean
  followed: number
  total: number
  helped?: boolean
  note?: string
}

/** A skill's uses, newest first, and the line that sums them up */
export interface SkillUses {
  summary: string
  uses: SkillUseRow[]
}

// Review and tuning (phase 4, src/skills/review.ts, tune.ts): what the
// recap says of your skills, a change your AI proposes from how sessions
// used one, and how it went after

/** Why a skill needs a look */
export type SkillLookKind =
  | 'not-invoked'
  | 'wrong-work'
  | 'skipped'
  | 'added'
  | 'wider'
  | 'together'
  | 'unused'

/** A session behind a look, newest first */
export interface SkillEvidence {
  session: { tool: SkillTool; id: string }
  at: string
  task?: { id: string; title: string }
  note: string
}

/** A skill the week's recap asks you to look at (at most two) */
export interface SkillLook {
  /** `${week}:${skill}:${kind}`: what Not now takes */
  id: string
  skill: string
  version: number
  area?: { id: string; name: string }
  kind: SkillLookKind
  /** The signal, in the app's words */
  line: string
  evidence: SkillEvidence[]
  /**
   * tune: your AI proposes a change; rest: rest it; scope: widen its scope;
   * none: open the skill
   */
  offer: 'tune' | 'rest' | 'scope' | 'none'
  /** wider: where it was used outside its scope */
  areas?: { id: string; name: string }[]
  /** together: the skill it is used with */
  with?: string
  lastUsed?: string
  /** Where it is linked */
  tools?: SkillTool[]
}

/** A change to a skill your AI proposes from how sessions used it */
export interface SkillTune {
  skill: string
  /** The version it changes */
  from: number
  /** SKILL.md at that version */
  was: string
  /** SKILL.md as proposed */
  text: string
  /** The CLI that wrote it */
  by: string
  switched?: Switch
  /** Where each changed line of text came from (unchanged lines: none) */
  lines: { line: number; from: string; unsourced?: true }[]
  takenOut: TakenOut[]
  /** One line on why, for the detail and the version's history */
  why: string
  at: string
}

/** A row of the before/after comparison */
export interface SkillAfterRow {
  kind: 'fit' | 'steps' | 'added' | 'helped'
  before: string
  after: string
  /** null: the same, or one side has nothing to say */
  better: boolean | null
}

/** How a changed skill did in the two weeks after, against the two before */
export interface SkillAfter {
  /** `${week}:${skill}:${to}`: what Keep takes */
  id: string
  skill: string
  from: number
  to: number
  /** When it changed */
  since: string
  /** What changed, in a line */
  change: string
  rows: SkillAfterRow[]
  /** More rows worse than better: Back to v<from> is offered first */
  worse: boolean
  /** Sessions on each side to compare; false: rows are empty */
  enough: boolean
  /** 'From 9 sessions and what you said at 7 wrap-ups', or not enough */
  source: string
}

/** A skill's month, for the monthly recap's table */
export interface SkillMonthRow {
  skill: string
  version: number
  area?: { id: string; name: string }
  /** Sessions that loaded it this month, and the month before */
  uses: number
  was: number
  /** Its steps the sessions followed, 0-100; null: none to check */
  steps: number | null
  helped: [number, number]
  /** Sessions it fit that went without it */
  notUsed: number
  /** What to fix next, or that nothing needs to */
  next: string
  verdict: 'working' | 'tune' | 'rest'
}

export interface SkillsMonth {
  summary: string
  rows: SkillMonthRow[]
}
