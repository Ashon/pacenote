import { ThumbsDown, ThumbsUp } from 'lucide-react'
import { ToolMark } from '@/components/sessions/tool-mark'
import { formatShortDay } from '@/lib/format'
import { useText } from '@/lib/i18n'
import { useSkillUses } from '@/lib/skill-use'
import { text } from './skill-uses.text'

export { text as usesText }

/**
 * A skill's sessions, newest first: when, in which tool, for which task, the
 * version, steps followed, and whether you said it helped (H9).
 */
export function UsedInSessions({ name }: { name: string }) {
  const t = useText(text)
  const uses = useSkillUses(name).data
  if (uses === undefined) return null
  return (
    <section aria-label={t.used}>
      <h3 className="text-section">{t.used}</h3>
      {uses?.summary && (
        <p data-skill-summary className="mt-1 text-meta text-muted-foreground">
          {uses.summary}
        </p>
      )}
      {!uses?.uses.length ? (
        <p className="mt-1.5 text-meta text-muted-foreground">{t.none}</p>
      ) : (
        <ul className="mt-1.5">
          {uses.uses.map((use) => (
            <li
              key={`${use.session.tool}:${use.session.id}`}
              data-skill-use={use.session.id}
              className="flex items-center gap-2.5 border-t border-border py-1.5 text-body"
            >
              <span className="w-14 shrink-0 text-meta text-muted-foreground tabular-nums">
                {formatShortDay(use.at)}
              </span>
              <ToolMark tool={use.session.tool} className="size-3.5 shrink-0" />
              <a
                href={`#/sessions/${encodeURIComponent(use.session.id)}`}
                className="min-w-0 flex-1 truncate hover:text-primary"
              >
                {use.task?.title ?? t.session}
              </a>
              <span className="shrink-0 text-meta text-muted-foreground">
                {[
                  use.version !== undefined && t.version(use.version),
                  use.invoked
                    ? use.total > 0 && t.followed(use.followed, use.total)
                    : use.offered
                      ? t.offeredNotUsed
                      : t.notUsed,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {use.helped !== undefined && (
                <span
                  data-helped={use.helped}
                  title={[use.helped ? t.helped : t.notHelped, use.note]
                    .filter(Boolean)
                    .join(': ')}
                  className={
                    use.helped ? 'text-primary' : 'text-status-interrupted'
                  }
                >
                  {use.helped ? (
                    <ThumbsUp aria-label={t.helped} className="size-3.5" />
                  ) : (
                    <ThumbsDown aria-label={t.notHelped} className="size-3.5" />
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
