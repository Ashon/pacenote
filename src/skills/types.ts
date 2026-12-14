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
