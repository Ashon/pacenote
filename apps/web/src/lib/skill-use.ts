import type {
  NewSessionDraft,
  SessionTalk,
  SessionWrapDraft,
} from '@src/sessions/types'
import type { OfferedSkill, SessionSkill, SkillUses } from '@src/skills/types'
import { useQuery } from '@tanstack/react-query'

export type {
  OfferedSkill,
  SessionSkill,
  SkillFeedback,
} from '@src/skills/types'
export { skillLine } from '@src/skills/offer-line'

/** The skills Pacenote offers a session started from a task (H13) */
export const offeredOf = (
  draft: NewSessionDraft | null | undefined
): OfferedSkill[] => draft?.skills ?? []

/** A session's skills: offered or used, and how it went (H14) */
export const sessionSkillsOf = (
  view: SessionTalk | SessionWrapDraft | null | undefined
): SessionSkill[] => (view && 'skills' in view ? (view.skills ?? []) : [])

/** A skill's sessions: where it was used or offered, newest first (H9) */
export function useSkillUses(name: string | undefined) {
  const bridge = window.pacenoteDesktop?.skills
  return useQuery({
    queryKey: ['skill-uses', name ?? ''],
    queryFn: async (): Promise<SkillUses | null> => {
      const answer = name ? await bridge?.uses(name) : undefined
      return answer && !('error' in answer) ? answer : null
    },
    enabled: Boolean(name && bridge),
  })
}

/** A session's page, by the id Sessions keeps it under: tool:session */
export const sessionHref = (session: { tool: string; id: string }) =>
  `#/sessions/${encodeURIComponent(`${session.tool}:${session.id}`)}`
