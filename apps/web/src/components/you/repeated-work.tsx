import { CLI_NAMES, cliOrder, isOwnCli, type OwnCli } from '@src/tasks/own-ai'
import type { SkillScope } from '@src/skills/types'
import type { RecapView } from '@src/you/types'
import {
  ChevronRight,
  CircleCheck,
  Repeat2,
  RotateCcw,
  TriangleAlert,
  Undo2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PaceSpinner } from '@/components/pace-spinner'
import { ToolMark } from '@/components/sessions/tool-mark'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { InlineError } from '@/components/ui/inline-error'
import { Segmented } from '@/components/ui/segmented'
import { formatShortDay } from '@/lib/format'
import { useText } from '@/lib/i18n'
import {
  repeatedOf,
  useRepeated,
  type RepeatedSession,
  type RepeatedTask,
  type RepeatedWork,
  type SkillDraft,
} from '@/lib/repeated'
import { useSkills } from '@/lib/skills'
import { cn, go } from '@/lib/utils'
import { switchLine } from '../settings/own-ai-status'
import { text } from './repeated-work.text'
import { installedTools, ToolLine } from './skills-page'

/**
 * Repeated work at the end of a week's recap: the same kind of task done 3
 * times or more in 2 weeks, with sessions whose steps look alike (src/skills).
 * Its evidence opens under it, where a task or session can be said to be
 * other work; Make it a skill has your AI draft a SKILL.md from them, which
 * becomes a skill only when you save it.
 */
export function RepeatedWorkCards({ view }: { view: RecapView }) {
  const works = repeatedOf(view)
  // Said Later: gone from this recap until it is opened again
  const [later, setLater] = useState<string[]>([])
  const shown = works.filter((work) => !later.includes(work.id))
  if (shown.length === 0) return null
  return (
    <>
      {shown.map((work) => (
        <RepeatedCard
          key={work.id}
          work={work}
          onLater={() => setLater([...later, work.id])}
        />
      ))}
    </>
  )
}

/** The tasks and sessions that still count */
const counted = (work: RepeatedWork) => {
  const tasks = work.tasks.filter((task) => !task.different)
  return {
    tasks: tasks.length,
    sessions: tasks.flatMap((task) =>
      task.sessions.filter((session) => !session.different)
    ).length,
  }
}

function RepeatedCard({
  work,
  onLater,
}: {
  work: RepeatedWork
  onLater: () => void
}) {
  const t = useText(text)
  const repeated = useRepeated()
  const [open, setOpen] = useState(false)
  const [drafting, setDrafting] = useState(false)
  const [error, setError] = useState<string>()
  const count = counted(work)
  const sessions = work.tasks.reduce((n, task) => n + task.sessions.length, 0)
  const act = async (call: Promise<string | undefined>) => setError(await call)
  return (
    <section
      aria-label={t.repeated}
      data-repeated={work.id}
      className="mt-5 rounded-xl border bg-card px-4 pt-3 pb-3.5"
    >
      <p className="flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
        <Repeat2 aria-hidden="true" className="size-3.5" />
        {t.repeated}
      </p>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <h3 className="text-copy font-semibold">{work.title}</h3>
        <span className="text-meta text-muted-foreground">
          {[t.times(work.times, work.days), work.area?.name]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      <p className="mt-1 text-body">{t.eachTime(work.steps)}</p>
      <Collapsible open={open} onOpenChange={setOpen} className="mt-2">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="group flex items-center gap-1.5 rounded-sm text-meta text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <ChevronRight
              aria-hidden="true"
              className={cn(
                'size-3.5 transition-transform',
                open && 'rotate-90'
              )}
            />
            {t.evidence(work.tasks.length, sessions)}
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="mt-2 border-t border-border">
            {work.tasks.map((task) => (
              <EvidenceTask
                key={task.id}
                task={task}
                onDifferent={(ref, back) =>
                  void act(repeated.differentWork(work.id, ref, back))
                }
              />
            ))}
          </ul>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted-foreground">
            <StepChip shared label={t.shared} />
            {t.sharedHint}
            <StepChip shared={false} label={t.once} className="ml-2" />
            {t.onceHint}
          </p>
        </CollapsibleContent>
      </Collapsible>
      <InlineError error={error} className="mt-2" />
      {repeated.ready && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => setDrafting(true)}>
            {t.makeSkill}
          </Button>
          <Button size="sm" variant="ghost" onClick={onLater}>
            {t.later}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            onClick={() => void act(repeated.dismiss(work.id))}
          >
            {t.dontAsk}
          </Button>
          <span className="ml-auto text-meta text-muted-foreground">
            {t.writtenFrom(count.tasks, count.sessions)}
          </span>
        </div>
      )}
      <DraftSheet
        work={work}
        open={drafting}
        onClose={() => setDrafting(false)}
      />
    </section>
  )
}

function StepChip({
  label,
  shared,
  className,
}: {
  label: string
  shared: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-px text-caption',
        shared ? 'bg-primary/12 font-semibold text-primary' : 'bg-muted',
        className
      )}
    >
      {label}
    </span>
  )
}

function EvidenceTask({
  task,
  onDifferent,
}: {
  task: RepeatedTask
  onDifferent: (
    ref: { task: string } | { session: string },
    back?: boolean
  ) => void
}) {
  const t = useText(text)
  return (
    <li
      data-evidence-task={task.id}
      className={cn('py-2.5', task.different && 'text-muted-foreground')}
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
        <CircleCheck
          aria-hidden="true"
          className="size-4 shrink-0 text-primary"
        />
        <span className={cn('font-semibold', task.different && 'line-through')}>
          {task.title}
        </span>
        <span className="text-meta text-muted-foreground">
          {[task.outcome, formatShortDay(task.at)].filter(Boolean).join(' · ')}
        </span>
        <span className="flex-1" />
        <Different
          title={task.title}
          different={task.different}
          onChange={(back) => onDifferent({ task: task.id }, back)}
        />
      </div>
      {task.different ? (
        <p className="mt-0.5 pl-6.5 text-meta">{t.leftOut}</p>
      ) : (
        <ul className="mt-1.5 flex flex-col gap-2 pl-6.5">
          {task.sessions.map((session) => (
            <EvidenceSession
              key={session.id}
              session={session}
              onDifferent={(back) => onDifferent({ session: session.id }, back)}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

function EvidenceSession({
  session,
  onDifferent,
}: {
  session: RepeatedSession
  onDifferent: (back: boolean) => void
}) {
  const t = useText(text)
  return (
    <li
      data-evidence-session={session.id}
      className={cn(
        'flex items-start gap-2.5',
        session.different &&
          '-mx-2 rounded-lg bg-well px-2 py-1.5 text-muted-foreground'
      )}
    >
      <ToolMark tool={session.tool} className="mt-1 size-3.5" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className={cn(session.different && 'line-through')}>
            {session.title}
          </span>
          <span className="text-meta text-muted-foreground">
            {[
              CLI_NAMES[session.tool],
              session.minutes !== undefined && t.minutes(session.minutes),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </p>
        {session.different ? (
          <p className="text-meta">{t.leftOut}</p>
        ) : (
          <p className="mt-1 flex flex-wrap gap-1">
            {session.steps.map((step, i) => (
              <StepChip key={i} label={step.label} shared={step.shared} />
            ))}
          </p>
        )}
      </div>
      <Different
        title={session.title}
        different={session.different}
        onChange={onDifferent}
      />
    </li>
  )
}

/** Not the same work, or taking that back */
function Different({
  title,
  different,
  onChange,
}: {
  title: string
  different: boolean
  /** back: it is the same work after all */
  onChange: (back: boolean) => void
}) {
  const t = useText(text)
  return different ? (
    <Button size="xs" variant="ghost" onClick={() => onChange(true)}>
      <Undo2 />
      {t.undo}
    </Button>
  ) : (
    <Button
      size="xs"
      variant="ghost"
      className="text-muted-foreground"
      aria-label={t.notTheSameFor(title)}
      onClick={() => onChange(false)}
    >
      <X />
      {t.notTheSame}
    </Button>
  )
}

/** The draft your AI writes, to read, change and save */
function DraftSheet({
  work,
  open,
  onClose,
}: {
  work: RepeatedWork
  open: boolean
  onClose: () => void
}) {
  const t = useText(text)
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[calc(100vh-3rem)] w-[62rem] max-w-[calc(100vw-2rem)] overflow-hidden">
        <header className="border-b border-border px-6 pt-5 pb-4">
          <DialogTitle className="text-section">{t.draftTitle}</DialogTitle>
          <DialogDescription asChild>
            <div className="mt-1 text-body text-muted-foreground">
              {work.title}
            </div>
          </DialogDescription>
        </header>
        {open && <DraftBody work={work} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

/** The AI that writes first now, as Write it up names it */
function useWriter(): OwnCli | undefined {
  const [writer, setWriter] = useState<OwnCli>()
  useEffect(() => {
    void window.pacenoteDesktop?.ai.now().then((now) => {
      if (now) setWriter(cliOrder(now.chosen, now.fallback, now.state)[0])
    })
  }, [])
  return writer
}

/** name and description from SKILL.md's frontmatter */
const frontmatter = (file: string, key: string) =>
  new RegExp(`^${key}:\\s*(.+)$`, 'm')
    .exec(/^---\n([\s\S]*?)\n---/.exec(file)?.[1] ?? '')?.[1]
    ?.trim()

function DraftBody({
  work,
  onClose,
}: {
  work: RepeatedWork
  onClose: () => void
}) {
  const t = useText(text)
  const repeated = useRepeated()
  const writer = useWriter()
  const [draft, setDraft] = useState<SkillDraft>()
  const [file, setFile] = useState('')
  const [back, setBack] = useState<number[]>([])
  const [scope, setScope] = useState<SkillScope>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<string>()
  const asked = useRef(false)
  const write = async (again?: boolean) => {
    setBusy(true)
    setDraft(undefined)
    setError(undefined)
    const answer = await repeated.draft(work.id, again)
    setBusy(false)
    if ('error' in answer) return setError(answer.error)
    setDraft(answer)
    setFile(answer.text)
    setBack([])
    setScope(answer.scope)
  }
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    void write()
  }, [])

  if (saved) return <Saved name={saved} onClose={onClose} />
  if (!draft)
    return (
      <div className="px-6 py-5">
        {busy ? (
          <div
            aria-busy
            className="flex items-start gap-3 rounded-xl bg-card-accent px-4 py-3.5"
          >
            <PaceSpinner writing />
            <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
              <span className="text-meta text-muted-foreground">
                {t.writing(writer ? CLI_NAMES[writer] : t.yourAi)}
              </span>
              <span className="writing-line w-[92%]" />
              <span className="writing-line w-[64%]" />
            </div>
          </div>
        ) : (
          <InlineError error={error} />
        )}
      </div>
    )

  const count = counted(work)
  const lines = draft.text.split('\n')
  // An area's skill can go to all projects instead, and back
  const area = draft.scope.kind === 'area' ? work.area : undefined
  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-6 overflow-y-auto px-6 py-4">
        <div className="flex min-h-0 flex-col gap-2">
          <p className="text-meta text-muted-foreground">
            {t.wroteIt(
              isOwnCli(draft.by) ? CLI_NAMES[draft.by] : draft.by,
              count.tasks,
              count.sessions
            )}
            {draft.switched && (
              <span data-switch> · {switchLine(draft.switched)}</span>
            )}
          </p>
          <textarea
            aria-label={t.skillFile}
            value={file}
            spellCheck={false}
            onChange={(event) => setFile(event.target.value)}
            rows={22}
            className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 font-mono text-meta leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40"
          />
        </div>
        <div className="flex flex-col gap-4">
          <section aria-label={t.sources}>
            <h4 className="text-meta font-medium text-muted-foreground">
              {t.sources}
            </h4>
            <ul className="mt-1.5 flex flex-col gap-1.5 rounded-xl bg-well px-3 py-2.5">
              {draft.lines.map((source) => (
                <li
                  key={source.line}
                  data-draft-line={source.line}
                  data-unsourced={source.unsourced || undefined}
                  className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-2.5 text-meta"
                >
                  <span
                    className="truncate font-mono"
                    title={t.line(source.line)}
                  >
                    {lines[source.line - 1]?.trim() || t.line(source.line)}
                  </span>
                  {source.unsourced ? (
                    <span className="flex gap-1.5 text-status-interrupted">
                      <TriangleAlert className="mt-0.5 size-3 shrink-0" />
                      {source.from}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{source.from}</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section aria-label={t.takenOut}>
            <h4 className="text-meta font-medium text-muted-foreground">
              {t.takenOut}
            </h4>
            {draft.takenOut.length === 0 ? (
              <p className="mt-1 text-meta text-muted-foreground">
                {t.nothingTakenOut}
              </p>
            ) : (
              <>
                <p className="mt-0.5 text-meta text-muted-foreground">
                  {t.takenOutHint}
                </p>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {draft.takenOut.map((item, i) => (
                    <li
                      key={i}
                      data-taken-out={item.kind}
                      className="flex items-center gap-2.5 text-meta"
                    >
                      <span
                        className={cn(
                          'truncate font-mono',
                          back.includes(i) && 'text-muted-foreground'
                        )}
                      >
                        {item.kind === 'token' ? mask(item.text) : item.text}
                      </span>
                      <span className="min-w-0 flex-1 text-muted-foreground">
                        {t.kinds[item.kind]}
                      </span>
                      {item.kind !== 'token' && !back.includes(i) && (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => {
                            setFile(
                              file.replaceAll(item.placeholder, item.text)
                            )
                            setBack([...back, i])
                          }}
                        >
                          <RotateCcw />
                          {t.putBack}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      </div>
      <footer className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-3.5">
        {area && scope && (
          <>
            <span className="text-meta text-muted-foreground">{t.scope}</span>
            <Segmented
              label={t.scope}
              value={scope.kind}
              options={[
                { value: 'area', label: t.thisArea(area.name) },
                { value: 'all', label: t.allProjects },
              ]}
              onChange={(kind) =>
                setScope(kind === 'all' ? { kind: 'all' } : draft.scope)
              }
            />
          </>
        )}
        <InlineError error={error} />
        <span className="flex-1" />
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => void write(true)}
        >
          <RotateCcw />
          {t.writeAgain}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t.discard}
        </Button>
        <Button
          disabled={busy || !file.trim()}
          onClick={async () => {
            setBusy(true)
            const name = frontmatter(file, 'name') ?? draft.name
            const failed = await repeated.save(work.id, {
              name,
              description:
                frontmatter(file, 'description') ?? draft.description,
              text: file,
              scope: scope ?? draft.scope,
            })
            setBusy(false)
            if (failed) setError(failed)
            else setSaved(name)
          }}
        >
          {t.save}
        </Button>
      </footer>
    </>
  )
}

/** A token's ends, so it can be told which one without showing it */
const mask = (token: string) =>
  token.length > 8
    ? `${token.slice(0, 4)}${'•'.repeat(8)}${token.slice(-4)}`
    : '•'.repeat(token.length)

/** Saved: a draft in Skills, with the switches that put it in your tools */
function Saved({ name, onClose }: { name: string; onClose: () => void }) {
  const t = useText(text)
  const skills = useSkills()
  const [error, setError] = useState<string>()
  const view = skills.data
  const skill = view?.skills.find((each) => each.name === name)
  const installed = installedTools(view?.tools ?? [])
  return (
    <>
      <div data-saved-skill={name} className="flex flex-col gap-2 px-6 py-5">
        <p role="status" className="text-copy">
          <span className="font-mono font-semibold">{name}</span>{' '}
          <span className="text-muted-foreground">{t.savedAs}</span>
        </p>
        {skill &&
          (installed.size > 0 ? (
            <>
              <p className="text-body text-muted-foreground">{t.turnOn}</p>
              <ToolLine
                skill={skill}
                installed={installed}
                onError={setError}
              />
            </>
          ) : (
            <p className="text-body text-muted-foreground">{t.noTools}</p>
          ))}
        <InlineError error={error} />
      </div>
      <footer className="flex justify-end gap-2 border-t border-border px-6 py-3.5">
        <Button
          variant="ghost"
          onClick={() => {
            onClose()
            go(`#/you/skills/${encodeURIComponent(name)}`)
          }}
        >
          {t.openInSkills}
        </Button>
        <Button onClick={onClose}>{t.done}</Button>
      </footer>
    </>
  )
}
