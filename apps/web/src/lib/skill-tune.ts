// Phase 4 (review and tuning) on the recap and the skill's detail
import type { SkillTune } from '@src/skills/types'
import type { RecapView } from '@src/you/types'
import { useQueryClient } from '@tanstack/react-query'
import { useText } from '@/lib/i18n'

// Only the desktop app tunes skills
const text = {
  en: { notHere: 'Not on this device' },
  ko: { notHere: '이 기기에서는 할 수 없어요' },
}

export type { SkillAfter, SkillLook, SkillTune } from '@src/skills/types'

export const looksOf = (view: RecapView) => view.skillLooks ?? []
export const aftersOf = (view: RecapView) => view.skillAfter ?? []
export const monthOf = (view: RecapView) => view.skillsMonth

const bridge = () => window.pacenoteDesktop?.skills

const failed = (answer: object): answer is { error: string } =>
  'error' in answer

/**
 * What you do with a skill the recap brings up: not now, tune it (your AI
 * drafts, you save), keep a tuned version. Each answers what went wrong in
 * the app's words, or nothing.
 */
export function useSkillTuning() {
  const client = useQueryClient()
  const t = useText(text)
  const recap = async (
    call: Promise<RecapView | { error: string }> | undefined
  ) => {
    const view = await call
    if (!view) return t.notHere
    if (failed(view)) return view.error
    await client.invalidateQueries({ queryKey: ['recap'] })
    return undefined
  }
  return {
    notNow: (id: string) => recap(bridge()?.notNow(id)),
    keep: (id: string) => recap(bridge()?.keepTune(id)),
    /** Reads the recap again, as after resting a skill */
    refresh: () => client.invalidateQueries({ queryKey: ['recap'] }),
    /** week: the recap week whose card asked, so its why reads that week */
    tune: async (
      skill: string,
      again?: boolean,
      week?: string
    ): Promise<SkillTune | { error: string }> =>
      (await bridge()?.tune(skill, again, week)) ?? { error: t.notHere },
    save: async (skill: string, how: { from: number; text: string }) => {
      const view = await bridge()?.saveTune(skill, how)
      if (!view) return t.notHere
      if (failed(view)) return view.error
      client.setQueryData(['skills'], view)
      await Promise.all(
        ['recap', 'skill', 'skill-uses'].map((key) =>
          client.invalidateQueries({ queryKey: [key] })
        )
      )
      return undefined
    },
  }
}
