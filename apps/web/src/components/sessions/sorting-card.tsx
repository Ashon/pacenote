import type { PaceSorting } from '@src/pace/todo'
import type { TaskView } from '@src/tasks/types'
import { Check, CircleCheck, Layers, Route } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { InlineError } from '@/components/ui/inline-error'
import { useText } from '@/lib/i18n'
import { useBundles, useDecide, useTasks } from '@/lib/tasks'
import { cn } from '@/lib/utils'
import { text } from './sorting-card.text'

/**
 * Pace's suggestion on Todo (V4, N8), from its propose_sorting step: a line
 * for each group to make, task to put with a group, or task to close. You
 * pick the lines and apply them; Pace itself changes nothing. A line shows
 * as applied once Todo is that way already, so the card needs no record of
 * its own.
 */

interface Line {
  key: string
  kind: 'group' | 'close' | 'plan'
  title: string
  /** What it says under the title: the tasks, or why */
  detail?: string
  why?: string
  /** Todo is that way already */
  applied: boolean
  /** A task it names is no longer open */
  gone: boolean
  /** A plan's steps, in order */
  steps?: { number: number; title: string; repo?: string; after: number[] }[]
  apply: () => Promise<string | undefined>
}

export function SortingCard({ sorting }: { sorting: PaceSorting }) {
  const t = useText(text)
  const list = useTasks().data
  const bundles = useBundles()
  const decide = useDecide()
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  if (!list) return null

  const byId = new Map(list.tasks.map((task) => [task.id, task]))
  const groups = list.bundles?.groups ?? []
  const groupOf = (id: string) => groups.find((g) => g.tasks.includes(id))
  const open = (id: string) => byId.get(id)?.status === 'open'
  const titleOf = (id: string) => byId.get(id)?.title ?? id
  const groupName = (id: string) => {
    const group = groups.find((g) => g.id === id)
    return group?.fill?.title ?? group?.name ?? t.aGroup
  }

  const plan = sorting.plan
  const planLine = (): Line | undefined => {
    if (!plan || !bundles.canPlan) return undefined
    const ids = plan.steps.map((step) => step.task)
    const group = groupOf(ids[0]!)
    // Applied once a group is this plan: its steps, in this order
    const applied =
      !!group?.plan &&
      ids.every(
        (id, index) =>
          groupOf(id)?.id === group.id && group.plan!.steps[index]?.task === id
      )
    return {
      key: 'plan',
      kind: 'plan',
      title: `${t.plan} · ${plan.title}`,
      why: plan.why,
      applied,
      gone: !applied && !ids.every(open),
      steps: plan.steps.map((step, index) => {
        const after = step.after ?? (index > 0 ? [ids[index - 1]!] : [])
        return {
          number: index + 1,
          title: titleOf(step.task),
          ...(byId.get(step.task)?.repo && { repo: byId.get(step.task)!.repo }),
          after: after.map((id) => ids.indexOf(id) + 1).filter((n) => n > 0),
        }
      }),
      apply: () => bundles.plan(plan.title, plan.steps),
    }
  }
  const planned = planLine()

  const lines: Line[] = [
    ...(planned ? [planned] : []),
    ...sorting.groups.map((line, at): Line => {
      const target = line.into ?? groupOf(line.tasks[0]!)?.id
      const applied =
        !!target && line.tasks.every((id) => groupOf(id)?.id === target)
      return {
        key: `group:${at}`,
        kind: 'group',
        title: line.into
          ? t.with(groupName(line.into))
          : `${t.group} · ${line.title}`,
        detail: line.tasks.map(titleOf).join(' · '),
        why: line.why,
        applied,
        gone: !applied && !line.tasks.every(open),
        apply: () => bundles.bundle(line.tasks, line.into),
      }
    }),
    ...sorting.close.map((line, at): Line => {
      const task: TaskView | undefined = byId.get(line.task)
      const applied = !!task && task.status !== 'open'
      return {
        key: `close:${at}`,
        kind: 'close',
        title: titleOf(line.task),
        detail: line.as === 'dismissed' ? t.dismissed : t.done,
        why: line.why,
        applied,
        gone: !task,
        apply: async () => {
          await decide(line.task, { status: line.as })
          return undefined
        },
      }
    }),
  ]
  const chosen = lines.filter(
    (line) => !line.applied && !line.gone && !off.has(line.key)
  )
  const left = lines.some((line) => !line.applied && !line.gone)

  const apply = async () => {
    setBusy(true)
    setError(undefined)
    for (const line of chosen) {
      const failed = await line.apply().catch((e: Error) => e.message)
      if (failed) {
        setError(failed)
        break
      }
    }
    setBusy(false)
  }

  return (
    <section
      aria-label={t.title}
      data-sorting-card
      className="rounded-xl border bg-card px-4 py-3"
    >
      <h3 className="text-copy font-medium">{t.title}</h3>
      <p className="text-meta text-muted-foreground">{t.readOnly}</p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {lines.map((line) => {
          const done = line.applied || line.gone
          const Icon =
            line.kind === 'plan'
              ? Route
              : line.kind === 'group'
                ? Layers
                : CircleCheck
          return (
            <li key={line.key} className="flex items-start gap-2.5">
              {done ? (
                <span className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center text-muted-foreground">
                  {line.applied && <Check className="size-4" />}
                </span>
              ) : (
                <input
                  type="checkbox"
                  className="mt-1 size-4 shrink-0 accent-primary"
                  aria-label={t.choose(line.title)}
                  checked={!off.has(line.key)}
                  disabled={busy}
                  onChange={(event) => {
                    const next = new Set(off)
                    if (event.target.checked) next.delete(line.key)
                    else next.add(line.key)
                    setOff(next)
                  }}
                />
              )}
              <div className={cn('min-w-0 flex-1', done && 'opacity-60')}>
                <p className="flex items-center gap-1.5 text-copy">
                  <Icon
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-muted-foreground"
                  />
                  <span className="truncate">{line.title}</span>
                  {line.applied && (
                    <span className="shrink-0 text-meta text-muted-foreground">
                      {t.applied}
                    </span>
                  )}
                  {line.gone && (
                    <span className="shrink-0 text-meta text-muted-foreground">
                      {t.gone}
                    </span>
                  )}
                </p>
                {line.detail && (
                  <p className="text-meta text-muted-foreground">
                    {line.detail}
                  </p>
                )}
                {line.steps && (
                  <ol data-plan-steps className="mt-0.5 flex flex-col gap-0.5">
                    {line.steps.map((step) => (
                      <li key={step.number} className="flex gap-1.5 text-meta">
                        <span className="w-3.5 shrink-0 text-right text-muted-foreground tabular-nums">
                          {step.number}
                        </span>
                        <span className="min-w-0">
                          {step.title}
                          <span className="text-muted-foreground">
                            {' · '}
                            {[
                              step.repo,
                              step.after.length
                                ? t.after(step.after)
                                : step.number > 1
                                  ? t.anyTime
                                  : undefined,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
                {line.why && (
                  <p className="text-meta text-muted-foreground">{line.why}</p>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {left ? (
        <div className="mt-3 flex justify-end">
          <Button
            size="sm"
            disabled={busy || !chosen.length}
            onClick={() => void apply()}
          >
            {t.apply(chosen.length)}
          </Button>
        </div>
      ) : (
        <p className="mt-2 text-meta text-muted-foreground">{t.allApplied}</p>
      )}
      <InlineError error={error} className="mt-2" />
    </section>
  )
}
