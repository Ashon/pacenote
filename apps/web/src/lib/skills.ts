import type { SkillDetail, SkillsView } from '@src/skills/types'
import { useQuery, useQueryClient } from '@tanstack/react-query'

type Skills = NonNullable<NonNullable<Window['pacenoteDesktop']>['skills']>

/** An answer that is the app's words for what went wrong */
const failed = (answer: object): answer is { error: string } =>
  'error' in answer

/** The skills Pacenote keeps, from the desktop app (none on the dev server) */
export function useSkills() {
  const bridge = window.pacenoteDesktop?.skills
  return useQuery({
    queryKey: ['skills'],
    queryFn: async () => {
      const view = await bridge!.list()
      if (failed(view)) throw new Error(view.error)
      return view
    },
    enabled: Boolean(bridge),
    refetchInterval: 30_000,
  })
}

/** One skill with its SKILL.md, for its sheet */
export function useSkill(name: string | undefined) {
  const bridge = window.pacenoteDesktop?.skills
  return useQuery({
    queryKey: ['skill', name],
    queryFn: async () => {
      const detail = await bridge!.get(name!)
      if (failed(detail)) throw new Error(detail.error)
      return detail
    },
    enabled: Boolean(bridge && name),
  })
}

/**
 * Changes to your skills. Each answers the error in the app's words, or
 * nothing when it worked; the list (and the open skill) follow it.
 */
export function useChangeSkills() {
  const bridge = window.pacenoteDesktop?.skills
  const client = useQueryClient()
  const list = async (
    call: (skills: Skills) => Promise<SkillsView | { error: string }>
  ): Promise<string | undefined> => {
    if (!bridge) return undefined
    const view = await call(bridge)
    if (failed(view)) return view.error
    client.setQueryData(['skills'], view)
    await client.invalidateQueries({ queryKey: ['skill'] })
    return undefined
  }
  const detail = async (
    name: string,
    call: (skills: Skills) => Promise<SkillDetail | { error: string }>
  ): Promise<string | undefined> => {
    if (!bridge) return undefined
    const answer = await call(bridge)
    if (failed(answer)) return answer.error
    client.setQueryData(['skill', name], answer)
    await client.invalidateQueries({ queryKey: ['skills'] })
    return undefined
  }
  return {
    install: (...args: Parameters<Skills['install']>) =>
      list((skills) => skills.install(...args)),
    uninstall: (...args: Parameters<Skills['uninstall']>) =>
      list((skills) => skills.uninstall(...args)),
    setState: (...args: Parameters<Skills['setState']>) =>
      list((skills) => skills.setState(...args)),
    import: (path: string) => list((skills) => skills.import(path)),
    repair: (name: string) => list((skills) => skills.repair(name)),
    create: (draft: Parameters<Skills['create']>[0]) =>
      list((skills) => skills.create(draft)),
    edit: (name: string, text: string) =>
      detail(name, (skills) => skills.edit(name, text)),
    revert: (name: string, version: number) =>
      detail(name, (skills) => skills.revert(name, version)),
  }
}
