/**
 * Which skills a session used, from each tool's own log (checked against the
 * tools' logs on 2026-12-15):
 * - Claude Code: an assistant tool_use named "Skill" with input.skill (a
 *   plugin's as "plugin:name"), or a skill you typed as /name, which its log
 *   keeps as <command-name>/name</command-name> (built-in commands look the
 *   same, so typed uses count only through countedUses, against your
 *   skills);
 * - Codex: it has no skill tool; it reads the skill's SKILL.md with a shell
 *   command (cat, sed, head... <skills folder>/<name>/SKILL.md);
 * - opencode: a tool part named "skill" with input.id (`opencode session
 *   export`, or session_part in its database).
 */
export interface SkillUse {
  name: string
  at?: string
  /** typed: you typed /name (Claude Code); else the agent loaded it */
  typed?: boolean
}

/** At most this many uses a session keeps */
export const SKILL_USES = 200

const COMMAND = /<command-name>\/([^<\s]+)<\/command-name>/g

/** The skills you typed in a Claude Code message (/name) */
export function typedSkills(text: string): string[] {
  return [...text.matchAll(COMMAND)].map((m) => m[1] as string)
}

/** A Claude Code tool_use block's skill, when it is the Skill tool */
export function claudeSkill(block: {
  type?: string
  name?: string
  input?: unknown
}): string | undefined {
  if (block.type !== 'tool_use' || block.name !== 'Skill') return undefined
  const skill = (block.input as { skill?: unknown } | undefined)?.skill
  return typeof skill === 'string' && skill ? skill : undefined
}

/** A skill's SKILL.md in a skills folder: skills/ starts a path part */
const SKILL_PATH =
  /(?<=^|[\s"'=/\\])skills\/([a-z0-9][a-z0-9-]{0,63})\/SKILL\.md/g
/** Commands that read a file (not ones that write, move or remove it) */
const READS = /(?:^|[^\w-])(cat|sed|head|tail|less|more|bat|nl|view)\s/

/** Commands that only print their arguments: a cat in them is words */
const PRINTS = /^\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(?:echo|printf)\b/

/**
 * The skills a Codex command reads: a reading command (cat, sed, head...) on
 * <skills folder>/<name>/SKILL.md, in the same part of the command line (not
 * after ;, &&, || or |). Writing or removing one is not using it, nor is
 * printing a line that names one (echo "cat .../SKILL.md").
 */
export function codexSkills(command: string): string[] {
  const names = new Set<string>()
  // A command inside JSON keeps its line breaks as \n
  for (const part of command.replace(/\\n/g, '\n').split(/;|&&|\|\||\||\n/)) {
    if (PRINTS.test(part)) continue
    for (const match of part.matchAll(SKILL_PATH)) {
      const before = part.slice(0, match.index)
      if (READS.test(before)) names.add(match[1] as string)
    }
  }
  return [...names]
}

/** An opencode tool part's skill, when it is the skill tool */
export function opencodeSkill(part: {
  type?: string
  name?: string
  state?: { input?: unknown }
}): string | undefined {
  if (part.type !== 'tool' || part.name !== 'skill') return undefined
  const id = part.state?.input as { id?: unknown; name?: unknown } | undefined
  const name = id?.id ?? id?.name
  return typeof name === 'string' && name ? name : undefined
}

/**
 * The uses that count: typed ones only when the name is one of your skills
 * (a typed /name may be a built-in command such as /effort). Whatever counts
 * uses reads them through this.
 */
export function countedUses(
  uses: readonly SkillUse[],
  skills: ReadonlySet<string>
): SkillUse[] {
  return uses.filter((use) => !use.typed || skills.has(use.name))
}

/** Adds a use, up to SKILL_USES */
export function addUse(uses: SkillUse[], use: SkillUse): void {
  if (uses.length < SKILL_USES) uses.push(use)
}
