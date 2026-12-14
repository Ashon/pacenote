import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { readRepos } from '../tasks/folders.js'
import { parseSkill, SKILL_FILE, skillFolders } from './files.js'
import { isOurLink, repoSkillsDir, toolInstalled } from './links.js'
import type { FoundSkill, SkillTool } from './types.js'
import { SKILL_TOOLS } from './types.js'

/**
 * Your own skills, in each tool's skills folders on this Mac and in your
 * repositories' (those Pacenote knows the folder of): what Pacenote could
 * copy in. Pacenote's own links are not yours; Claude Code's synced skills
 * (claude.ai's) and Codex's system ones are left out.
 */
const USER_FOLDERS: Record<SkillTool, string[][]> = {
  claude: [['.claude', 'skills']],
  codex: [
    ['.agents', 'skills'],
    ['.codex', 'skills'],
  ],
  opencode: [['.config', 'opencode', 'skills']],
}
const LEFT_OUT = new Set(['synced'])

function skillAt(
  dataDir: string,
  folder: string,
  tool: SkillTool,
  repo?: string
): Omit<FoundSkill, 'kept'> | undefined {
  const name = path.basename(folder)
  if (LEFT_OUT.has(name) || isOurLink(dataDir, folder)) return undefined
  const file = path.join(folder, SKILL_FILE)
  if (!existsSync(file)) return undefined
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
  const skill = parseSkill(text)
  return {
    // The tools know a skill by its folder's name, whatever SKILL.md says
    name,
    description: skill.description ?? '',
    path: folder,
    tool,
    ...(repo ? { repo } : {}),
  }
}

export function findSkills(
  dataDir: string,
  home: string,
  kept: (name: string) => boolean
): FoundSkill[] {
  const found: FoundSkill[] = []
  const seen = new Set<string>()
  const add = (skill: Omit<FoundSkill, 'kept'> | undefined) => {
    if (!skill || seen.has(skill.path)) return
    seen.add(skill.path)
    found.push({ ...skill, kept: kept(skill.name) })
  }
  for (const tool of SKILL_TOOLS) {
    if (!toolInstalled(home, tool)) continue
    for (const parts of USER_FOLDERS[tool])
      for (const folder of skillFolders(path.join(home, ...parts)))
        add(skillAt(dataDir, folder, tool))
  }
  for (const [repo, folder] of Object.entries(readRepos(dataDir))) {
    if (!existsSync(folder)) continue
    for (const tool of SKILL_TOOLS)
      for (const skill of skillFolders(repoSkillsDir(folder, tool)))
        add(skillAt(dataDir, skill, tool, repo))
  }
  return found.sort((a, b) => a.name.localeCompare(b.name))
}
