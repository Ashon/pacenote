import { useCounts } from './uses.js'
import { homedir } from 'node:os'
import { z } from 'zod'
import { respond, type TaskTools } from '../tasks/mcp-shared.js'
import { readYou } from '../you/store.js'
import { check, skillErrorWords } from './check.js'
import { redactSecrets } from '../broker/redact.js'
import { takeOut } from './draft.js'
import { parseSkill, skillText } from './files.js'
import { knownNames } from './suggest.js'
import { createSkill, skillsView } from './store.js'
import type {
  SkillHealth,
  SkillPlaceView,
  SkillScope,
  SkillState,
  SkillTool,
  SkillView,
} from './types.js'

/**
 * my_skills: the skills Pacenote keeps for the user, what each is for and
 * where it is linked. The skills themselves load in the tools as any skill
 * does; this says which are the user's Pacenote ones, for this folder too.
 * save_skill: a new skill as a draft, linked nowhere: the user reads it in
 * Pacenote and turns it on for the tools they want.
 */
export function registerSkillTools(tools: TaskTools): void {
  const { server, options, now } = tools
  server.registerTool(
    'my_skills',
    {
      description:
        'The skills the user keeps in Pacenote: each one name, what it is ' +
        'for, where it applies (all their work, or one area and its ' +
        'repositories) and whether it applies in this folder, its state ' +
        '(draft, in use, resting), which tools have it linked, how many ' +
        'sessions used it in the last 30 days, when it was last used and ' +
        'whether the user said it helped. A skill in use loads in those ' +
        'tools like any other skill, by its name.',
      inputSchema: {
        state: z
          .enum(['draft', 'in-use', 'resting', 'deleted'])
          .optional()
          .describe('Only skills in this state; all but deleted ones without'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ state }) =>
      respond(options, () => {
        const view = viewNow(tools)
        const counts = useCounts(options.dataDir, now())
        const skills = view.skills
          .filter((skill) =>
            state ? skill.state === state : skill.state !== 'deleted'
          )
          .map((skill) => ({
            ...skillLine(skill, options.repo),
            ...usedWords(counts.get(skill.name)),
          }))
        return skills.length
          ? { skills }
          : {
              skills,
              note: state
                ? `No skills ${stateWords[state]}.`
                : 'The user keeps no skills in Pacenote yet.',
            }
      })
  )
  registerSkillsForTool(tools)
  registerSaveSkill(tools)
}

/** The skills Pacenote keeps, as the screen has them now */
function viewNow({ options, now }: TaskTools) {
  return skillsView(
    {
      dataDir: options.dataDir,
      home: options.home ?? homedir(),
      now: () => new Date(now()),
      locale: 'en',
    },
    { found: false }
  )
}

/** A place a tool has a skill linked at and working */
const working = (health: SkillHealth) =>
  health === 'linked' || health === 'via-claude'

/**
 * list_skills_for_tool: only the skills one tool loads now, the ones in use
 * with a working link for it (opencode's through Claude Code's too); drafts,
 * resting skills and broken or missing links are left out
 */
function registerSkillsForTool(tools: TaskTools): void {
  const { server, options } = tools
  server.registerTool(
    'list_skills_for_tool',
    {
      description:
        'The Pacenote skills one tool (claude: Claude Code, codex, opencode) ' +
        'loads now: each one in use with a working link for that tool, ' +
        'its name, what it is for, where it applies and whether it applies ' +
        'in this folder, and where it is linked. Drafts, resting skills and ' +
        'links that are missing or broken are left out (my_skills lists all).',
      inputSchema: {
        tool: z
          .enum(['claude', 'codex', 'opencode'])
          .describe('The tool whose skills to list'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ tool }) =>
      respond(options, () => {
        const skills = viewNow(tools).skills.flatMap((skill) => {
          if (skill.state !== 'in-use') return []
          const places = skill.places.filter(
            (p) => p.tool === tool && working(p.health)
          )
          if (!places.length) return []
          const { name, description, appliesTo, appliesHere, version } =
            skillLine(skill, options.repo)
          return [
            {
              name,
              description,
              appliesTo,
              ...(appliesHere === undefined ? {} : { appliesHere }),
              linkedAt: places.map(placeWords),
              version,
            },
          ]
        })
        return skills.length
          ? { tool, skills }
          : {
              tool,
              skills,
              note: `No Pacenote skill is linked for ${toolNames[tool]} now.`,
            }
      })
  )
}

const toolNames: Record<SkillTool, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  opencode: 'opencode',
}

/** Where a place is: all the user's work, or one repository */
const placeWords = (p: SkillPlaceView) =>
  `${p.place.kind === 'repo' ? p.place.repo : 'their user folder'}${
    p.health === 'via-claude' ? ' (through Claude Code)' : ''
  }`

/** save_skill: a draft only; the user installs it in Pacenote */
function registerSaveSkill({ server, options, now }: TaskTools): void {
  server.registerTool(
    'save_skill',
    {
      description:
        'Saves a new skill in Pacenote as a DRAFT for the user to read: it is ' +
        'linked into no tool until the user turns it on in Pacenote ' +
        '(Areas > Skills). Write it for work the user repeats: what to do in ' +
        'general, the steps in order and the checks before it is done, ' +
        'without names of people, channels, internal hosts, links or secrets.',
      inputSchema: {
        name: z
          .string()
          .describe(
            'Lower-case words joined by -, up to 64 characters ("release-notes")'
          ),
        description: z
          .string()
          .max(1024)
          .describe('One line: what the skill does and when to use it'),
        instructions: z
          .string()
          .max(256 * 1024)
          .describe("SKILL.md's body in Markdown (no frontmatter)"),
        applies_to: z
          .enum(['all', 'here'])
          .optional()
          .describe(
            "all: all the user's work (the default); here: the area this " +
              "folder's repository is in"
          ),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    ({ name, description, instructions, applies_to }) =>
      respond(options, () => {
        const context = {
          dataDir: options.dataDir,
          home: options.home ?? homedir(),
          now: () => new Date(now()),
          locale: 'en' as const,
        }
        const scope = applies_to === 'here' ? areaHere(options) : undefined
        if (applies_to === 'here' && !scope)
          return {
            saved: false,
            note: "This folder's repository is in none of the user's areas: save it for all their work, or ask which area.",
          }
        try {
          const skillName = check.name(name, 'en')
          // As a draft from a recap: secrets, links, hosts, emails, people
          // and channels taken out before it is kept
          const { text, takenOut } = takeOut(
            redactSecrets(
              skillText(
                skillName,
                description.replace(/\s+/g, ' ').trim(),
                parseSkill(instructions).body
              )
            ),
            knownNames(options.dataDir)
          )
          const kept = parseSkill(text)
          const skill = createSkill(context, {
            name: skillName,
            description: kept.description ?? '',
            text: kept.body,
            scope: scope ?? { kind: 'all' },
            by: 'pace',
          })
          return {
            saved: true,
            name: skill.name,
            state: 'drafted',
            ...(takenOut.length
              ? {
                  takenOut: takenOut.map((item) =>
                    item.kind === 'token'
                      ? `${item.placeholder}: a secret`
                      : `${item.placeholder}: ${item.text}`
                  ),
                }
              : {}),
            note:
              'Saved as a draft, linked nowhere: the user reads it and turns it on in Pacenote (Areas > Skills).' +
              (takenOut.length
                ? ' Some text was taken out before saving (takenOut); the user can put it back by editing the skill there.'
                : ''),
          }
        } catch (error) {
          return {
            saved: false,
            note: skillErrorWords(error, 'en', context.home),
          }
        }
      })
  )
}

/** The area the folder's repository is in, as a skill's scope */
function areaHere(options: TaskTools['options']): SkillScope | undefined {
  const repo = options.repo?.toLowerCase()
  if (!repo) return undefined
  const area = readYou(options.dataDir).areas.find(
    (a) =>
      !a.left &&
      a.parts.some((p) => p.kind === 'repo' && p.id.toLowerCase() === repo)
  )
  if (!area) return undefined
  return {
    kind: 'area',
    area: area.id,
    repos: area.parts.flatMap((p) => (p.kind === 'repo' ? [p.label] : [])),
  }
}

const stateWords: Record<SkillState, string> = {
  draft: 'drafted',
  'in-use': 'in use',
  resting: 'resting',
  deleted: 'deleted',
}

/** How sessions used it (H14) and what the user said of it (H15) */
function usedWords(
  counts: ReturnType<typeof useCounts> extends Map<string, infer C>
    ? C | undefined
    : never
) {
  return {
    usesIn30Days: counts?.uses30 ?? 0,
    ...(counts?.lastUsed ? { lastUsed: counts.lastUsed } : {}),
    ...(counts && counts.helped + counts.notHelped
      ? {
          helped: `${counts.helped} of ${counts.helped + counts.notHelped} said it helped`,
        }
      : {}),
  }
}

function skillLine(skill: SkillView, repo: string | undefined) {
  const scope = skill.scope
  const here =
    scope.kind === 'all' ||
    (repo !== undefined &&
      scope.repos.some((r) => r.toLowerCase() === repo.toLowerCase()))
  const linked = skill.places
    .filter((p) => working(p.health))
    .map(
      (p) =>
        `${p.tool}${p.place.kind === 'repo' ? ` in ${p.place.repo}` : ''}${
          p.health === 'via-claude' ? ' (through Claude Code)' : ''
        }`
    )
  return {
    name: skill.name,
    description: skill.description,
    appliesTo:
      scope.kind === 'all'
        ? 'all their work'
        : `${skill.areaName ?? 'an area'}: ${scope.repos.join(', ')}`,
    ...(repo ? { appliesHere: here } : {}),
    state: stateWords[skill.state],
    linked,
    version: skill.version,
    updatedAt: skill.updatedAt,
  }
}
