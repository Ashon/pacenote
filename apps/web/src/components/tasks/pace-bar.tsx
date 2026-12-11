import { ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { PaceAvatar } from '@/components/pace-avatar'
import { Button } from '@/components/ui/button'
import { InlineError } from '@/components/ui/inline-error'
import { useText } from '@/lib/i18n'
import { usePaceStart } from '@/lib/pace'
import { text } from './pace-bar.text'

/**
 * "Sort out with Pace" on Todo (V4, N6): under the summary, above the list.
 * It says what Pace looks at, takes what you ask or one of the usual asks,
 * and opens Pace's conversation on its page. Pace runs only then (N10).
 */
export function PaceBar({
  tasks,
  projects,
}: {
  /** Open tasks */
  tasks: number
  /** Your projects (areas) */
  projects: number
}) {
  const t = useText(text)
  const pace = usePaceStart()
  const [said, setSaid] = useState('')
  if (!pace.can) return null
  const ask = (words: string) => void pace.start(words)
  return (
    <section
      aria-label={t.title}
      data-pace-bar
      className="mt-6 rounded-xl border bg-card px-4 py-3"
    >
      <div className="flex items-center gap-2.5">
        <PaceAvatar working={pace.starting} className="size-6" />
        <h2 className="text-copy font-medium">{t.title}</h2>
      </div>
      <p className="mt-1 text-copy text-muted-foreground">
        {t.scope(tasks, projects)}
      </p>
      <form
        className="mt-3 flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          ask(said)
        }}
      >
        <input
          value={said}
          onChange={(event) => setSaid(event.target.value)}
          placeholder={t.placeholder}
          aria-label={t.placeholder}
          disabled={pace.starting}
          className="h-9 min-w-0 flex-1 rounded-lg border bg-background px-3 text-copy outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
        />
        <Button
          type="submit"
          size="icon-sm"
          aria-label={t.send}
          disabled={!said.trim() || pace.starting}
        >
          <ArrowUp />
        </Button>
      </form>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {t.asks.map((words) => (
          <Button
            key={words}
            size="sm"
            variant="outline"
            disabled={pace.starting}
            onClick={() => ask(words)}
          >
            {words}
          </Button>
        ))}
      </div>
      <InlineError error={pace.error} className="mt-2" />
    </section>
  )
}
