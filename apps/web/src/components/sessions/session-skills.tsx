import { Sparkles, ThumbsDown, ThumbsUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useText } from '@/lib/i18n'
import type { SessionSkill, SkillFeedback } from '@/lib/skill-use'
import { cn } from '@/lib/utils'
import { text } from './session-skills.text'

/**
 * Under a session's header: each skill it was offered or used, the steps it
 * followed and skipped, and what you added after it (H14).
 */
export function SessionSkillLines({ skills }: { skills: SessionSkill[] }) {
  const t = useText(text)
  if (skills.length === 0) return null
  return (
    <ul
      aria-label={t.skillsLabel}
      className="mt-3 flex flex-col gap-1 rounded-[14px] bg-well px-4 py-2.5 text-meta"
    >
      {skills.map((skill) => (
        <li
          key={skill.name}
          data-session-skill={skill.name}
          className="flex flex-wrap items-center gap-x-2 gap-y-0.5"
        >
          <Sparkles aria-hidden="true" className="size-3.5 text-primary" />
          <span className="text-muted-foreground">{t.skill}</span>
          <span className="font-mono">{skill.name}</span>
          {skill.version !== undefined && (
            <span className="text-muted-foreground">v{skill.version}</span>
          )}
          <span aria-hidden="true" className="text-muted-foreground">
            ·
          </span>
          {skill.invoked ? (
            <>
              {skill.total > 0 && (
                <span>{t.followed(skill.followed, skill.total)}</span>
              )}
              {skill.skipped.map((step) => (
                <span key={step.step} className="text-status-interrupted">
                  {t.skipped(step.step, step.label)}
                </span>
              ))}
              {skill.added.length > 0 && (
                <span className="text-muted-foreground">
                  {t.added(skill.added.length, skill.added[0]!)}
                </span>
              )}
            </>
          ) : (
            <span className="text-muted-foreground">
              {skill.offered ? t.offeredNotUsed : t.notInvoked}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

/** What you say of one skill, until it is sent */
export interface FeedbackDraft {
  helped?: boolean
  note: string
  /** Candidate steps kept: labels from added and skipped */
  keep: string[]
}

/** Added steps are kept unless you uncheck them; skips are not */
export const feedbackStart = (skills: SessionSkill[]) =>
  Object.fromEntries(
    skills.map((skill) => [
      skill.name,
      { note: '', keep: [...skill.added] } satisfies FeedbackDraft,
    ])
  ) as Record<string, FeedbackDraft>

/** The skills you answered; ones you did not are skipped */
export const feedbackOf = (
  drafts: Record<string, FeedbackDraft>
): SkillFeedback[] =>
  Object.entries(drafts).flatMap(([skill, draft]) =>
    draft.helped === undefined
      ? []
      : [
          {
            skill,
            helped: draft.helped,
            ...(draft.note.trim() && { note: draft.note.trim() }),
            keep: draft.keep,
          },
        ]
  )

/**
 * At Wrap up: did each skill it used help, a line on what was missing, and
 * what the session did differently kept as steps for next time (H15).
 * Skippable: nothing is said of a skill you leave unanswered.
 */
export function SkillFeedbackBlock({
  skills,
  drafts,
  onChange,
}: {
  skills: SessionSkill[]
  drafts: Record<string, FeedbackDraft>
  onChange: (name: string, draft: FeedbackDraft) => void
}) {
  const t = useText(text)
  const used = skills.filter((skill) => skill.invoked)
  if (used.length === 0) return null
  return (
    <div className="flex flex-col gap-3">
      {used.map((skill) => {
        const draft = drafts[skill.name] ?? { note: '', keep: [] }
        const set = (change: Partial<FeedbackDraft>) =>
          onChange(skill.name, { ...draft, ...change })
        const toggle = (label: string) =>
          set({
            keep: draft.keep.includes(label)
              ? draft.keep.filter((each) => each !== label)
              : [...draft.keep, label],
          })
        const candidates = skill.added.length + skill.skipped.length
        return (
          <section
            key={skill.name}
            data-skill-feedback={skill.name}
            aria-label={t.didItHelp(skill.name, skill.version)}
            className="flex flex-col gap-2.5 rounded-[12px] bg-well px-3.5 py-3"
          >
            <p className="flex items-center gap-1.5 text-meta text-muted-foreground">
              <Sparkles aria-hidden="true" className="size-3.5 text-primary" />
              {t.didItHelp(skill.name, skill.version)}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  [true, t.helped, ThumbsUp],
                  [false, t.notReally, ThumbsDown],
                ] as const
              ).map(([value, label, Icon]) => (
                <Button
                  key={label}
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-pressed={draft.helped === value}
                  className={cn(
                    draft.helped === value &&
                      'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15'
                  )}
                  onClick={() =>
                    set({ helped: draft.helped === value ? undefined : value })
                  }
                >
                  <Icon />
                  {label}
                </Button>
              ))}
              <Input
                value={draft.note}
                aria-label={t.missingFor(skill.name)}
                placeholder={t.missing}
                onChange={(event) => set({ note: event.target.value })}
                className="h-8 min-w-48 flex-1"
              />
            </div>
            {candidates > 0 && (
              <fieldset className="flex flex-col gap-1 border-t border-border/60 pt-2">
                <legend className="mb-1 text-meta text-muted-foreground">
                  {t.differently}
                </legend>
                {skill.added.map((label) => (
                  <label
                    key={`added:${label}`}
                    className="flex cursor-pointer items-start gap-2.5 text-body"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 accent-primary"
                      checked={draft.keep.includes(label)}
                      onChange={() => toggle(label)}
                    />
                    <span className="min-w-0 flex-1">
                      {t.youAdded} <b className="font-semibold">{label}</b>
                      <span className="text-meta text-muted-foreground">
                        {' '}
                        · {t.forNextTime}
                      </span>
                    </span>
                  </label>
                ))}
                {skill.skipped.map((step) => (
                  <label
                    key={`skipped:${step.step}`}
                    className="flex cursor-pointer items-start gap-2.5 text-body"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 accent-primary"
                      checked={draft.keep.includes(step.label)}
                      onChange={() => toggle(step.label)}
                    />
                    <span className="min-w-0 flex-1">
                      {t.skippedStep(step.step, step.label)}
                      <span className="text-meta text-muted-foreground">
                        {' '}
                        · {t.justThisTime}
                      </span>
                    </span>
                  </label>
                ))}
                <p className="text-meta text-muted-foreground">
                  {t.feedbackHint}
                </p>
              </fieldset>
            )}
          </section>
        )
      })}
    </div>
  )
}
