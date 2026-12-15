import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { replaceFile } from '../json-file.js'

/**
 * A skill's files: its folder in Pacenote's data folder (skills/<name>, with
 * SKILL.md and whatever else it carries) and its earlier SKILL.md texts
 * (skills/.history/<name>/<version>.md), for undo.
 */
export const SKILLS_DIR = 'skills'
const HISTORY_DIR = '.history'
export const SKILL_FILE = 'SKILL.md'

export const skillsRoot = (dataDir: string) => path.join(dataDir, SKILLS_DIR)

export const skillDir = (dataDir: string, name: string) =>
  path.join(skillsRoot(dataDir), name)

const historyFile = (dataDir: string, name: string, version: number) =>
  path.join(skillsRoot(dataDir), HISTORY_DIR, name, `${version}.md`)

/** What SKILL.md's frontmatter says, and the instructions under it */
export interface SkillText {
  name?: string
  description?: string
  body: string
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

/** A frontmatter value: plain, or in single or double quotes */
function unquote(value: string): string {
  const v = value.trim()
  const quote = v[0]
  if (v.length >= 2 && (quote === '"' || quote === "'") && v.endsWith(quote)) {
    const inner = v.slice(1, -1)
    return quote === '"'
      ? inner.replace(/\\"/g, '"').replace(/\\\\/g, '\\')
      : inner.replace(/''/g, "'")
  }
  return v
}

/** Text with LF line ends: how SKILL.md is compared and written */
export const lf = (text: string) => text.replace(/\r\n?/g, '\n')

/**
 * Reads SKILL.md's name and description (the two fields the tools read) and
 * its body. A folded value (description: >) takes the indented lines under it.
 */
export function parseSkill(text: string): SkillText {
  const match = FRONTMATTER.exec(text)
  if (!match) return { body: text }
  const fields: Record<string, string> = {}
  const lines = (match[1] ?? '').split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const field = /^([A-Za-z_-]+):\s*(.*)$/.exec(lines[i] ?? '')
    if (!field?.[1]) continue
    let value = field[2] ?? ''
    if (/^[>|][-+]?$/.test(value.trim())) {
      const folded: string[] = []
      while (/^\s+\S/.test(lines[i + 1] ?? ''))
        folded.push((lines[++i] ?? '').trim())
      value = folded.join(value.trim().startsWith('|') ? '\n' : ' ')
    } else value = unquote(value)
    fields[field[1]] = value
  }
  return {
    ...(fields.name ? { name: fields.name } : {}),
    ...(fields.description ? { description: fields.description } : {}),
    body: text.slice(match[0].length),
  }
}

/** A description on one line, quoted when YAML would read it otherwise */
function yamlValue(value: string): string {
  const line = value.replace(/\s+/g, ' ').trim()
  return /^[\w(][^:#]*$/.test(line) && !/\s$/.test(line)
    ? line
    : `"${line.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** SKILL.md from a name, a description and the instructions */
export function skillText(
  name: string,
  description: string,
  body: string
): string {
  const text = body.replace(/^\s*\n/, '')
  return `---\nname: ${name}\ndescription: ${yamlValue(description)}\n---\n\n${
    text.endsWith('\n') ? text : `${text}\n`
  }`
}

export function readSkillText(dataDir: string, name: string): string {
  return readFileSync(path.join(skillDir(dataDir, name), SKILL_FILE), 'utf8')
}

/** Writes a new skill's folder with its SKILL.md */
export function writeNewSkill(dataDir: string, name: string, text: string) {
  const dir = skillDir(dataDir, name)
  mkdirSync(dir, { recursive: true })
  replaceFile(path.join(dir, SKILL_FILE), text)
}

/**
 * Writes SKILL.md, keeping the text it had as version for undo
 * (readVersion)
 */
export function writeSkillText(
  dataDir: string,
  name: string,
  text: string,
  version: number
): void {
  const keep = historyFile(dataDir, name, version)
  mkdirSync(path.dirname(keep), { recursive: true })
  writeFileSync(keep, readSkillText(dataDir, name))
  replaceFile(path.join(skillDir(dataDir, name), SKILL_FILE), text)
}

/** SKILL.md as it was at a version kept for undo, if it is kept */
export function readVersion(
  dataDir: string,
  name: string,
  version: number
): string | undefined {
  const file = historyFile(dataDir, name, version)
  return existsSync(file) ? readFileSync(file, 'utf8') : undefined
}

/** The skill folders under a skills folder (not hidden ones) */
export function skillFolders(dir: string): string[] {
  try {
    return readdirSync(dir)
      .filter((name) => !name.startsWith('.'))
      .map((name) => path.join(dir, name))
  } catch {
    return []
  }
}
