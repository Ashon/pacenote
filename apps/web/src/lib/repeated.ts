import type { RepeatedWork, SkillDraft } from '@src/skills/types'
import type { RecapView } from '@src/you/types'
import { useQueryClient } from '@tanstack/react-query'

export type {
  RepeatedSession,
  RepeatedTask,
  RepeatedWork,
  SkillDraft,
} from '@src/skills/types'

type Skills = NonNullable<NonNullable<Window['pacenoteDesktop']>['skills']>
type Ref = Parameters<Skills['differentWork']>[1]

/** The recap's repeated work, as the week's recap view brings it */
export const repeatedOf = (view: RecapView): RepeatedWork[] =>
  view.repeated ?? []

const bridge = () => window.pacenoteDesktop?.skills

const failed = (answer: object): answer is { error: string } =>
  'error' in answer

/**
 * What you do with repeated work: say a task or session is other work (or
 * take that back), ask no more, have it drafted, save the draft. Each
 * answers the app's words for what went wrong, or nothing.
 */
export function useRepeated() {
  const client = useQueryClient()
  const recap = async (
    call: Promise<RecapView | { error: string }> | undefined
  ) => {
    const view = await call
    if (!view) return undefined
    if (failed(view)) return view.error
    await client.invalidateQueries({ queryKey: ['recap'] })
    return undefined
  }
  return {
    ready: Boolean(bridge()),
    differentWork: (id: string, ref: Ref, back?: boolean) =>
      recap(bridge()?.differentWork(id, ref, back)),
    dismiss: (id: string) => recap(bridge()?.dismiss(id)),
    draft: async (
      id: string,
      again?: boolean
    ): Promise<SkillDraft | { error: string }> =>
      (await bridge()?.draft(id, again)) ?? { error: 'Not on this device' },
    save: async (
      id: string,
      draft: Parameters<Skills['saveDraft']>[1]
    ): Promise<string | undefined> => {
      const view = await bridge()?.saveDraft(id, draft)
      if (!view) return undefined
      if (failed(view)) return view.error
      client.setQueryData(['skills'], view)
      await client.invalidateQueries({ queryKey: ['recap'] })
      return undefined
    },
  }
}
