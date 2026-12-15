import { CLI_NAMES, isOwnCli } from '@src/tasks/own-ai'
import type { RepeatLook, SkillScope } from '@src/skills/types'
import type { RecapView } from '@src/you/types'
import {
  ChevronRight,
  CircleCheck,
  Repeat2,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
import { sessionHref } from '@/lib/skill-use'
import { useSkills } from '@/lib/skills'
import { cn, go } from '@/lib/utils'
import { switchLine } from '../settings/own-ai-status'
import { LineSources, TakenOutList, WritingBlock } from './draft-parts'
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
  // The sheet outlives its card: once saved, the recap read again no
  // longer has the work
  const [drafting, setDrafting] = useState<RepeatedWork>()
  const shown = works.filter((work) => !later.includes(work.id))
  // Nothing to suggest: what the look went over, and why it found none
  if (works.length === 0 && !drafting)
    return view.repeatLook ? <RepeatLookNote look={view.repeatLook} /> : null
  if (shown.length === 0 && !drafting) return null
  return (
    <>
      {shown.map((work) => (
        <RepeatedCard
          key={work.id}
          work={work}
          onLater={() => setLater([...later, work.id])}
          onDraft={() => setDrafting(work)}
        />
      ))}
      {drafting && (
        <DraftSheet
          work={drafting}
          open
          onClose={() => setDrafting(undefined)}
        />
      )}
    </>
  )
}

/** What the week's look for repeated work went over, when it found none */
function RepeatLookNote({ look }: { look: RepeatLook }) {
  const t = useText(text)
  const why =
    look.why === 'few'
      ? t.whyFew(look.needed)
      : look.why === 'unlike'
        ? t.whyUnlike(look.closest, look.needed)
        : look.why === 'skipped'
          ? t.whySkipped
          : undefined
  return (
    <section
      aria-label={t.repeated}
      data-repeat-look={look.why ?? ''}
      className="mt-5 text-meta text-muted-foreground"
    >
      <p className="flex items-center gap-1.5 font-medium">
        <Repeat2 aria-hidden="true" className="size-3.5" />
        {t.repeated}
      </p>
      <p className="mt-1">
        {t.lookedAt(look.sessions + look.alone, look.tasks, look.days)}
      </p>
      {why && <p data-why={look.why}>{why}</p>}
    </section>
  )
}

/** Its tasks, not the sessions that stand for one */
const tasksOf = (work: RepeatedWork) =>
  work.tasks.filter((task) => !task.alone).length

/** The tasks and sessions that still count */
const counted = (work: RepeatedWork) => {
  const tasks = work.tasks.filter((task) => !task.different)
  return {
    tasks: tasks.filter((task) => !task.alone).length,
    sessions: tasks.flatMap((task) =>
      task.sessions.filter((session) => !session.different)
    ).length,
  }
}

function RepeatedCard({
  work,
  onLater,
  onDraft,
}: {
  work: RepeatedWork
  onLater: () => void
  onDraft: () => void
}) {
  const t = useText(text)
  const repeated = useRepeated()
  const [open, setOpen] = useState(false)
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
            {t.evidence(tasksOf(work), sessions)}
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
          <Button size="sm" onClick={() => onDraft()}>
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
  if (task.alone)
    return (
      <AloneSession
        task={task}
        onDifferent={(back) => onDifferent({ task: task.id }, back)}
      />
    )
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

/**
 * A session linked to no task, standing for one: shown as the session it is,
 * opening the session's page (there is no task to open)
 */
function AloneSession({
  task,
  onDifferent,
}: {
  task: RepeatedTask
  onDifferent: (back: boolean) => void
}) {
  const t = useText(text)
  const session = task.sessions[0]
  if (!session) return null
  return (
    <li
      data-evidence-task={task.id}
      data-alone
      className={cn(
        'flex items-start gap-2.5 py-2.5',
        task.different && 'text-muted-foreground'
      )}
    >
      <ToolMark tool={session.tool} className="mt-1 size-4" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <a
            href={sessionHref(session)}
            className={cn(
              'rounded-sm font-semibold underline-offset-2 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50',
              task.different && 'line-through'
            )}
          >
            {task.title}
          </a>
          <span className="text-meta text-muted-foreground">
            {[
              t.noTask(CLI_NAMES[session.tool]),
              session.minutes !== undefined && t.minutes(session.minutes),
              formatShortDay(task.at),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </p>
        {task.different ? (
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
        title={task.title}
        different={task.different}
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
        {busy ? <WritingBlock /> : <InlineError error={error} />}
      </div>
    )

  const count = counted(work)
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
          <LineSources lines={draft.lines} text={draft.text} edited={file} />
          <TakenOutList
            items={draft.takenOut}
            back={back}
            onPutBack={(item, i) => {
              setFile(file.replaceAll(item.placeholder, item.text))
              setBack([...back, i])
            }}
          />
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
