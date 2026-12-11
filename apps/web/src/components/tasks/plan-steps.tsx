import type { TaskBundle } from '@src/tasks/bundle-view'
import { stepsOf, type PlanStep } from '@src/tasks/plan'
import type { TaskView } from '@src/tasks/types'
import { Play, Route } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useText } from '@/lib/i18n'
import { taskHash } from '@/lib/tasks'
import { cn } from '@/lib/utils'
import { PacenoteMonoMark } from '../logo'
import { sessionHref } from '../sessions/session-open'
import { text } from './plan-steps.text'

/**
 * A group that is a plan (board V5): its steps across projects with where
 * each stands, a session prepared for a step that may go, and the switch
 * that starts the next step when you wrap one up (N9). Pace's line under the
 * group says what changed; nothing here starts a session by itself.
 */

/** A new session's page for a step: its draft carries the plan (N14) */
export const prepareHref = (task: string) =>
  `#/sessions/new/${encodeURIComponent(task)}`

/** The steps that may go now, in order */
export const nextSteps = (group: TaskBundle, members: readonly TaskView[]) =>
  group.plan
    ? stepsOf(group.plan, members).filter((step) => step.state === 'next')
    : []

/**
 * Pace's line under a plan's row: what happened when a step was wrapped up
 * with the switch on, else which steps are done and which may go now
 */
export function PlanLine({
  group,
  members,
}: {
  group: TaskBundle
  members: readonly TaskView[]
}) {
  const t = useText(text)
  if (!group.plan) return null
  const steps = stepsOf(group.plan, members)
  const next = steps.filter((step) => step.state === 'next')
  if (!next.length) return null
  // What the latest wrap-up did, for steps not done since
  const said = (group.plan.last ?? []).flatMap((last) => {
    const of = steps.find((step) => step.task.id === last.task)
    if (!of || of.state === 'done') return []
    const words =
      last.what === 'started'
        ? t.started(of.number)
        : last.what === 'busy'
          ? t.busy(of.number)
          : last.what === 'folder'
            ? t.folder(of.number)
            : t.failed(of.number)
    return [
      { words, session: last.what === 'started' ? last.session : undefined },
    ]
  })
  if (!said.length) {
    const done = steps.filter((step) => step.state === 'done')
    said.push({
      words: t.ready(
        done.map((step) => step.number),
        next.map((step) => step.number)
      ),
      session: undefined,
    })
  }
  return (
    <span data-plan-line className="inline-flex flex-wrap items-center gap-1.5">
      <PacenoteMonoMark className="size-3 text-primary" />
      {said.map((each, index) => (
        <span key={index} className="inline-flex items-center gap-1.5">
          <span>{each.words}</span>
          {each.session && (
            <a
              href={sessionHref(each.session)}
              className="text-primary hover:underline"
            >
              {t.openIt}
            </a>
          )}
        </span>
      ))}
    </span>
  )
}

/** The opened plan: its steps, and the switch */
export function PlanSteps({
  group,
  members,
  onChain,
}: {
  group: TaskBundle
  members: readonly TaskView[]
  /** Turns the switch on or off; none where this Mac has no plans */
  onChain?: (on: boolean) => void
}) {
  const t = useText(text)
  if (!group.plan) return null
  const steps = stepsOf(group.plan, members)
  return (
    <div data-plan-steps className="flex flex-col gap-1.5">
      <p className="flex items-center gap-1.5 text-caption text-muted-foreground">
        <Route aria-hidden="true" className="size-3.5" />
        {t.plan}
      </p>
      <ol className="flex flex-col gap-1.5">
        {steps.map((step) => (
          <StepRow key={step.task.id} step={step} />
        ))}
      </ol>
      {onChain && (
        <label className="mt-1 flex items-start gap-2.5">
          <Switch
            checked={Boolean(group.plan.chain)}
            onChange={onChain}
            label={t.chain}
            className="mt-0.5"
          />
          <span className="flex flex-col">
            <span className="text-copy">{t.chain}</span>
            <span className="text-meta text-muted-foreground">
              {t.chainWhy}
            </span>
          </span>
        </label>
      )}
    </div>
  )
}

function StepRow({ step }: { step: PlanStep }) {
  const t = useText(text)
  const { task } = step
  return (
    <li
      data-plan-step={step.state}
      className="flex min-w-0 items-start gap-2.5"
    >
      <span
        className={cn(
          'mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-meta font-medium tabular-nums',
          step.state === 'done'
            ? 'bg-muted text-muted-foreground'
            : step.state === 'next'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border text-muted-foreground'
        )}
      >
        {step.number}
      </span>
      <div className="min-w-0 flex-1">
        <a
          href={taskHash(task.id)}
          className={cn(
            'text-copy hover:text-primary',
            step.state === 'done' && 'text-muted-foreground'
          )}
        >
          {task.title}
        </a>
        <p className="text-meta text-muted-foreground">
          {[
            task.repo,
            t.state[step.state],
            step.state === 'waiting' && step.after.length
              ? t.after(step.after)
              : undefined,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {step.line && (
          <p className="text-meta text-foreground/80 select-text">
            {step.line}
          </p>
        )}
        {step.why && step.state !== 'done' && (
          <p className="text-meta text-muted-foreground">{step.why}</p>
        )}
      </div>
      {step.state === 'next' && window.pacenoteDesktop?.sessions && (
        <Button
          size="xs"
          variant="outline"
          asChild
          title={t.prepareFor(task.title)}
        >
          <a href={prepareHref(task.id)}>
            <Play />
            {t.prepare}
          </a>
        </Button>
      )}
    </li>
  )
}
