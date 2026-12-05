import type { SessionAsk } from '@src/sessions/types'
import { ShieldQuestion } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { InlineError } from '@/components/ui/inline-error'
import { ScrollArea } from '@/components/ui/scroll-area'
import { formatRelative, homePath } from '@/lib/format'
import { useText } from '@/lib/i18n'
import { useSessionActions } from '@/lib/sessions'
import { cn } from '@/lib/utils'
import { text } from './session-page.text'

/** What it asks before it acts, answered here (V3) */
export function AskCard({
  id,
  ask,
  cwd,
  by,
}: {
  id: string
  ask: SessionAsk
  cwd: string
  /** Who asks: Claude Code or Codex */
  by: string
}) {
  const t = useText(text)
  const act = useSessionActions(id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const plan = ask.kind === 'plan'
  const answer = (said: 'allow' | 'always' | 'deny') => {
    setBusy(true)
    setError(undefined)
    void act
      .answer(ask.id, said)
      .then(setError)
      .finally(() => setBusy(false))
  }
  const title = t.askTitle(ask.kind, ask.tool, by)
  return (
    <section
      aria-label={title}
      className="mt-4 ml-10 flex flex-col gap-2.5 rounded-[14px] bg-primary/8 px-4 py-3.5"
    >
      <p className="flex items-center gap-2 text-section">
        <ShieldQuestion aria-hidden="true" className="size-4 text-primary" />
        {title}
      </p>
      {ask.what && (
        <ScrollArea
          className="rounded-[10px] bg-background"
          viewportClassName="max-h-72"
        >
          <pre
            className={cn(
              'px-3 py-2 text-meta leading-relaxed break-words whitespace-pre-wrap select-text',
              !plan && 'font-mono'
            )}
          >
            {ask.what}
          </pre>
        </ScrollArea>
      )}
      {ask.why && (
        <p className="text-meta select-text">
          <span className="text-muted-foreground">{t.why} · </span>
          {ask.why}
        </p>
      )}
      <p className="text-meta text-muted-foreground">
        {t.askMeta(homePath(cwd), formatRelative(ask.at))}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy} onClick={() => answer('allow')}>
          {plan ? t.goAhead : t.allow}
        </Button>
        {(ask.rule || ask.always) && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => answer('always')}
          >
            {ask.rule ? t.allowRule(ask.rule) : t.allowAlways}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => answer('deny')}
        >
          {plan ? t.keepPlanning : t.deny}
        </Button>
      </div>
      <InlineError error={error} />
    </section>
  )
}
