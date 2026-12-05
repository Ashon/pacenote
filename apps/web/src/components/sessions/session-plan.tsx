import type { SessionPlanStep } from '@src/sessions/types'
import {
  ChevronDown,
  Circle,
  CircleCheck,
  CircleDot,
  ListChecks,
} from 'lucide-react'
import { useState } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useText } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { text } from './session-page.text'

/**
 * Its plan while it works, above the composer: how far along, the step it is
 * on, and each step when opened
 */
export function PlanBar({ plan }: { plan: SessionPlanStep[] }) {
  const t = useText(text)
  const [open, setOpen] = useState(false)
  const done = plan.filter((step) => step.state === 'done').length
  const now = plan.find((step) => step.state === 'doing')
  return (
    <div className="mb-3 rounded-lg border border-border bg-muted/40">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full min-w-0 items-center gap-2 px-3 py-2 text-left text-meta"
      >
        <ListChecks
          aria-hidden="true"
          className="size-3.5 shrink-0 text-muted-foreground"
        />
        <span className="shrink-0 font-medium">{t.plan}</span>
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {t.planDone(done, plan.length)}
        </span>
        {now && (
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            <span aria-hidden="true">· </span>
            {now.doing ?? now.text}
          </span>
        )}
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'ml-auto size-3.5 shrink-0 text-muted-foreground',
            open && 'rotate-180'
          )}
        />
      </button>
      {open && (
        <ScrollArea viewportClassName="max-h-48">
          <ol className="flex flex-col gap-1 px-3 pb-2.5">
            {plan.map((step, index) => (
              <li
                key={index}
                className={cn(
                  'flex items-start gap-2 text-meta',
                  step.state === 'done' && 'text-muted-foreground line-through',
                  step.state === 'doing' && 'font-medium'
                )}
              >
                {step.state === 'done' ? (
                  <CircleCheck
                    aria-hidden="true"
                    className="mt-0.5 size-3.5 shrink-0 text-status-succeeded"
                  />
                ) : step.state === 'doing' ? (
                  <CircleDot
                    aria-hidden="true"
                    className="mt-0.5 size-3.5 shrink-0 text-status-running"
                  />
                ) : (
                  <Circle
                    aria-hidden="true"
                    className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                  />
                )}
                <span className="min-w-0">{step.text}</span>
              </li>
            ))}
          </ol>
        </ScrollArea>
      )}
    </div>
  )
}
