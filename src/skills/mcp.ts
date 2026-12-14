import { homedir } from 'node:os'
import { z } from 'zod'
import { respond, type TaskTools } from '../tasks/mcp-shared.js'
import { skillsView } from './store.js'
import type { SkillState, SkillView } from './types.js'

/**
 * my_skills: the skills Pacenote keeps for the user, what each is for and
 * where it is linked. The skills themselves load in the tools as any skill
 * does; this says which are the user's Pacenote ones, for this folder too.
 * (save_skill, a draft from a recap, comes with the recap suggestions.)
 */
export function registerSkillTools({ server, options, now }: TaskTools): void {
  server.registerTool(
    'my_skills',
    {
      description:
        'The skills the user keeps in Pacenote: each one name, what it is ' +
        'for, where it applies (all their work, or one area and its ' +
        'repositories) and whether it applies in this folder, its state ' +
        '(draft, in use, resting) and which tools have it linked. A skill in ' +
        'use loads in those tools like any other skill, by its name.',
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
        const view = skillsView(
          {
            dataDir: options.dataDir,
            home: options.home ?? homedir(),
            now: () => new Date(now()),
            locale: 'en',
          },
          { found: false }
        )
        const skills = view.skills
          .filter((skill) =>
            state ? skill.state === state : skill.state !== 'deleted'
          )
          .map((skill) => skillLine(skill, options.repo))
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
}

const stateWords: Record<SkillState, string> = {
  draft: 'drafted',
  'in-use': 'in use',
  resting: 'resting',
  deleted: 'deleted',
}

function skillLine(skill: SkillView, repo: string | undefined) {
  const scope = skill.scope
  const here =
    scope.kind === 'all' ||
    (repo !== undefined &&
      scope.repos.some((r) => r.toLowerCase() === repo.toLowerCase()))
  const linked = skill.places
    .filter((p) => p.health === 'linked' || p.health === 'via-claude')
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
