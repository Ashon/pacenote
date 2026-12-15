import type { SkillView } from '@src/skills/types'
import { unsourcedLeft } from '@src/skills/unsourced'
import { CLI_NAMES } from '@src/tasks/own-ai'
import type { RecapView } from '@src/you/types'
import {
  ArrowRight,
  ChevronRight,
  CircleCheck,
  Moon,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  Undo2,
  Wrench,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ToolMark } from '@/components/sessions/tool-mark'
import { Pill } from '@/components/tasks/task-meta'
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
import { useLocale, useText } from '@/lib/i18n'
import { aroundChanges, lineDiff } from '@/lib/line-diff'
import { codeLines } from '@/lib/skill-code'
import { useChangeSkills } from '@/lib/skills'
import {
  aftersOf,
  looksOf,
  monthOf,
  useSkillTuning,
  type SkillAfter,
  type SkillLook,
  type SkillTune,
} from '@/lib/skill-tune'
import { sessionHref } from '@/lib/skill-use'
import { cn, go } from '@/lib/utils'
import {
  LineSources,
  SkillLine,
  TakenOutList,
  WritingBlock,
} from './draft-parts'
import { text } from './skill-review.text'

const skillHash = (name: string) => `#/you/skills/${encodeURIComponent(name)}`

/**
 * A week's recap, at its end: how a tuned skill did against the version
 * before it, and the skills that need a look (H16, H17, H11). Nothing when
 * there is none.
 */
export function SkillReviewCards({ view }: { view: RecapView }) {
  const afters = aftersOf(view)
  const looks = looksOf(view)
  // The sheet outlives its card: saving moves the skill on, and the recap
  // read again no longer has the look
  const [tuning, setTuning] = useState<string>()
  if (afters.length === 0 && looks.length === 0 && !tuning) return null
  return (
    <div className="mt-8 flex flex-col gap-4">
      {afters.map((after) => (
        <AfterCard key={after.id} after={after} />
      ))}
      {looks.map((look) => (
        <LookCard
          key={look.id}
          look={look}
          onTune={() => setTuning(look.skill)}
        />
      ))}
      {tuning && (
        <TuneSheet
          skill={tuning}
          week={view.key}
          onClose={() => setTuning(undefined)}
        />
      )}
    </div>
  )
}

function LookCard({ look, onTune }: { look: SkillLook; onTune: () => void }) {
  const t = useText(text)
  const tuning = useSkillTuning()
  const change = useChangeSkills()
  const [error, setError] = useState<string>()
  const unused = look.kind === 'unused'
  const locale = useLocale()
  const tools = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
    (look.tools ?? []).map((tool) => CLI_NAMES[tool])
  )
  const Icon = unused ? Moon : Wrench
  return (
    <section
      aria-label={look.skill}
      data-skill-look={look.skill}
      data-kind={look.kind}
      className="rounded-[14px] border border-border px-5 py-4"
    >
      <p className="flex items-center gap-1.5 text-meta text-muted-foreground">
        <Icon aria-hidden="true" className="size-3.5" />
        {unused ? t.unused : t.toLook}
      </p>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <a
          href={skillHash(look.skill)}
          className="font-mono text-copy font-semibold hover:text-primary"
        >
          {look.skill}
        </a>
        <span className="text-meta text-muted-foreground">v{look.version}</span>
        <span className="text-meta text-muted-foreground">
          {[
            look.area?.name,
            look.lastUsed && t.lastUsed(formatShortDay(look.lastUsed)),
            unused && tools && t.inTools(tools),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </p>
      <p className="mt-1 text-body">{look.line}</p>
      {unused && (
        <p className="mt-1 text-body text-muted-foreground">
          {t.restNote(tools)}
        </p>
      )}
      {look.evidence.length > 0 && (
        <Collapsible className="mt-2">
          <CollapsibleTrigger className="group flex items-center gap-1 text-meta text-muted-foreground hover:text-foreground">
            <ChevronRight
              aria-hidden="true"
              className="size-3.5 transition-transform group-data-[state=open]:rotate-90"
            />
            {t.evidence(look.evidence.length)}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="mt-1.5 flex flex-col">
              {look.evidence.map((item) => (
                <li
                  key={`${item.session.tool}:${item.session.id}`}
                  data-look-evidence={item.session.id}
                  className="flex items-center gap-2.5 border-t border-border py-1.5 text-body"
                >
                  <ToolMark
                    tool={item.session.tool}
                    className="size-3.5 shrink-0"
                  />
                  <a
                    href={sessionHref(item.session)}
                    className="min-w-0 truncate hover:text-primary"
                  >
                    {item.task?.title ?? t.session}
                  </a>
                  <span className="shrink-0 text-meta text-muted-foreground">
                    {formatShortDay(item.at)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-right text-meta text-status-interrupted">
                    {item.note}
                  </span>
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}
      <InlineError error={error} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {look.offer === 'tune' ? (
          <Button size="sm" onClick={onTune}>
            <Sparkles />
            {t.tuneIt}
          </Button>
        ) : look.offer !== 'rest' ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => go(skillHash(look.skill))}
          >
            {t.openSkill}
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={async () => {
              const failed = await change.setState(look.skill, 'resting')
              if (failed) setError(failed)
              else await tuning.refresh()
            }}
          >
            {t.restIt}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => setError(await tuning.notNow(look.id))}
        >
          {look.offer === 'rest' ? t.keep : t.notNow}
        </Button>
      </div>
    </section>
  )
}

function AfterCard({ after }: { after: SkillAfter }) {
  const t = useText(text)
  const tuning = useSkillTuning()
  const change = useChangeSkills()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const keep = async () => {
    setBusy(true)
    setError(await tuning.keep(after.id))
    setBusy(false)
  }
  const back = async () => {
    setBusy(true)
    // The version before comes back as the next one; the card goes with
    // the version it was about
    const failed = await change.revert(after.skill, after.from)
    if (failed) setError(failed)
    else await tuning.refresh()
    setBusy(false)
  }
  return (
    <section
      aria-label={t.afterTuning}
      data-skill-after={after.skill}
      data-worse={after.worse || undefined}
      className="rounded-[14px] border border-border px-5 py-4"
    >
      <p className="flex items-center gap-1.5 text-meta text-muted-foreground">
        <Sparkles aria-hidden="true" className="size-3.5" />
        {t.afterTuning}
      </p>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5">
        <a
          href={skillHash(after.skill)}
          className="font-mono text-copy font-semibold hover:text-primary"
        >
          {after.skill}
        </a>
        <span className="text-meta text-muted-foreground">
          {t.since(after.to, formatShortDay(after.since))}
        </span>
      </p>
      <p className="mt-0.5 text-meta text-muted-foreground">{after.change}</p>
      {!after.enough ? (
        <p className="mt-2 text-body text-muted-foreground">{after.source}</p>
      ) : (
        <table className="mt-3 w-full rounded-xl bg-well text-body">
          <thead>
            <tr className="text-meta text-muted-foreground">
              <th className="px-4 pt-2.5 text-left font-normal" />
              <th className="px-4 pt-2.5 text-right font-normal">
                {t.before(after.from)}
              </th>
              <th aria-hidden="true" />
              <th className="px-4 pt-2.5 text-right font-normal">
                {t.after(after.to)}
              </th>
            </tr>
          </thead>
          <tbody>
            {after.rows.map((row) => (
              <tr key={row.kind} data-after-row={row.kind}>
                <td className="px-4 py-1.5">{t.rows[row.kind]}</td>
                <td className="px-4 py-1.5 text-right tabular-nums text-muted-foreground">
                  {row.before}
                </td>
                <td className="w-6 text-muted-foreground">
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </td>
                <td
                  className={cn(
                    'px-4 py-1.5 text-right font-medium tabular-nums',
                    row.better === true && 'text-primary',
                    row.better === false && 'text-status-interrupted'
                  )}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {row.better === true && (
                      <CircleCheck aria-label={t.better} className="size-3.5" />
                    )}
                    {row.better === false && (
                      <TriangleAlert
                        aria-label={t.worse}
                        className="size-3.5"
                      />
                    )}
                    {row.after}
                  </span>
                </td>
              </tr>
            ))}
            <tr>
              <td colSpan={4} className="h-1.5" />
            </tr>
          </tbody>
        </table>
      )}
      {after.worse && (
        <p className="mt-2 text-body text-status-interrupted">
          {t.worseNote(after.to)}
        </p>
      )}
      <InlineError error={error} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {after.worse ? (
          <>
            <Button size="sm" disabled={busy} onClick={() => void back()}>
              <Undo2 />
              {t.backTo(after.from)}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void keep()}
            >
              {t.keepIt(after.to)}
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" disabled={busy} onClick={() => void keep()}>
              {t.keepIt(after.to)}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void back()}
            >
              <Undo2 />
              {t.backTo(after.from)}
            </Button>
          </>
        )}
        <span className="flex-1" />
        {after.enough && (
          <span className="text-meta text-muted-foreground">
            {after.source}
          </span>
        )}
      </div>
    </section>
  )
}

/** In a skill's detail: a new version your AI proposed, waiting for you */
export function TuneWaiting({ skill }: { skill: SkillView }) {
  const t = useText(text)
  const [open, setOpen] = useState(false)
  const tune = skill.tune
  if (!tune) return null
  return (
    <section
      aria-label={t.updateSuggested}
      data-tune-waiting
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-card-accent px-4 py-3"
    >
      <Sparkles aria-hidden="true" className="size-4 text-primary" />
      <span className="text-section">{t.updateSuggested}</span>
      <span className="min-w-0 flex-1 text-meta text-muted-foreground">
        {tune.why}
      </span>
      <Button size="sm" onClick={() => setOpen(true)}>
        {t.review}
      </Button>
      {open && <TuneSheet skill={skill.name} onClose={() => setOpen(false)} />}
    </section>
  )
}

/** A month's recap: every skill, how it was used, what to fix, a verdict */
export function SkillsMonthTable({ view }: { view: RecapView }) {
  const t = useText(text)
  const month = monthOf(view)
  if (!month || month.rows.length === 0) return null
  const verdictTone = {
    working: 'primary',
    tune: 'due',
    rest: 'muted',
  } as const
  return (
    <section aria-label={t.month} data-skills-month className="mt-8">
      <h3 className="flex flex-wrap items-baseline gap-x-2.5">
        <span className="text-section">{t.month}</span>
        <span className="text-meta text-muted-foreground">{month.summary}</span>
      </h3>
      <table className="mt-2 w-full text-body">
        <thead>
          <tr className="border-b border-border text-meta text-muted-foreground">
            <th className="py-2 text-left font-normal">{t.skill}</th>
            <th className="py-2 text-right font-normal">{t.uses}</th>
            <th className="py-2 text-right font-normal">{t.steps}</th>
            <th className="py-2 text-right font-normal">{t.helped}</th>
            <th className="py-2 text-right font-normal">{t.notUsed}</th>
            <th className="py-2 text-right font-normal">
              <span className="sr-only">{t.verdict}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {month.rows.map((row) => (
            <tr
              key={row.skill}
              data-month-skill={row.skill}
              className="border-b border-border align-top"
            >
              <td className="py-2.5 pr-4">
                <span className="flex flex-wrap items-center gap-2">
                  <a
                    href={skillHash(row.skill)}
                    className="font-mono hover:text-primary"
                  >
                    {row.skill}
                  </a>
                  {row.area && (
                    <Pill className="text-meta">{row.area.name}</Pill>
                  )}
                </span>
                <span
                  className={cn(
                    'mt-0.5 flex items-center gap-1.5 text-meta',
                    row.verdict === 'working'
                      ? 'text-muted-foreground'
                      : 'text-foreground'
                  )}
                >
                  {row.verdict !== 'working' && (
                    <ArrowRight
                      aria-hidden="true"
                      className="size-3 text-status-interrupted"
                    />
                  )}
                  {row.next}
                </span>
              </td>
              <td className="py-2.5 pl-3 text-right tabular-nums whitespace-nowrap">
                {row.uses}{' '}
                <span
                  title={t.was(row.was)}
                  className={cn(
                    'text-meta',
                    row.uses > row.was && 'text-primary',
                    row.uses < row.was && 'text-status-interrupted',
                    row.uses === row.was && 'text-muted-foreground'
                  )}
                >
                  {row.uses > row.was ? '↗' : row.uses < row.was ? '↘' : '→'}
                  {row.was}
                </span>
              </td>
              <td className="py-2.5 pl-3 text-right tabular-nums">
                {row.steps === null ? '–' : `${row.steps}%`}
              </td>
              <td className="py-2.5 pl-3 text-right tabular-nums">
                {row.helped[1] === 0
                  ? '–'
                  : `${row.helped[0]} / ${row.helped[1]}`}
              </td>
              <td
                className={cn(
                  'py-2.5 pl-3 text-right tabular-nums',
                  row.notUsed > 0 && 'text-status-interrupted'
                )}
              >
                {row.notUsed}
              </td>
              <td className="py-2.5 pl-3 text-right">
                <Pill
                  tone={verdictTone[row.verdict]}
                  data-verdict={row.verdict}
                >
                  {t.verdicts[row.verdict]}
                </Pill>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-meta text-muted-foreground">{t.monthLegend}</p>
    </section>
  )
}

/**
 * Tune a skill: your AI writes a new version from how sessions used it; you
 * see the change against the one you have, where each line came from and
 * what was taken out, change any of it, and save it as the next version.
 * Nothing changes until you save.
 */
export function TuneSheet({
  skill,
  week,
  onClose,
}: {
  skill: string
  /** The recap week whose card asked for it, if one did */
  week?: string
  onClose: () => void
}) {
  const t = useText(text)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100vh-4rem)] w-[62rem] max-w-[calc(100vw-2rem)] flex-col gap-0 p-0">
        <div className="flex flex-col gap-1 border-b border-border px-6 py-4">
          <DialogTitle className="text-heading">
            {t.tuneTitle(skill)}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {t.tuneTitle(skill)}
          </DialogDescription>
        </div>
        <TuneBody skill={skill} week={week} onClose={onClose} />
      </DialogContent>
    </Dialog>
  )
}

function TuneBody({
  skill,
  week,
  onClose,
}: {
  skill: string
  week?: string
  onClose: () => void
}) {
  const t = useText(text)
  const tuning = useSkillTuning()
  const [tune, setTune] = useState<SkillTune>()
  const [file, setFile] = useState('')
  const [back, setBack] = useState<number[]>([])
  const [show, setShow] = useState<'changes' | 'whole'>('changes')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<number>()
  const asked = useRef(false)
  const write = async (again?: boolean) => {
    setBusy(true)
    setTune(undefined)
    setError(undefined)
    const answer = await tuning.tune(skill, again, week)
    setBusy(false)
    if ('error' in answer) return setError(answer.error)
    setTune(answer)
    setFile(answer.text)
    setBack([])
  }
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    void write()
  }, [])

  if (saved)
    return (
      <>
        <p role="status" data-tuned={saved} className="px-6 py-5 text-copy">
          {t.savedAs(skill, saved)}
        </p>
        <footer className="flex justify-end gap-2 border-t border-border px-6 py-3.5">
          <Button
            variant="ghost"
            onClick={() => {
              onClose()
              go(skillHash(skill))
            }}
          >
            {t.openInSkills}
          </Button>
          <Button onClick={onClose}>{t.done}</Button>
        </footer>
      </>
    )
  if (!tune)
    return (
      <div className="px-6 py-5">
        {busy ? (
          <WritingBlock />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <InlineError error={error} />
            <span className="flex-1" />
            <Button variant="ghost" onClick={() => void write(true)}>
              <RotateCcw />
              {t.writeAgain}
            </Button>
            <Button variant="ghost" onClick={onClose}>
              {t.notNow}
            </Button>
          </div>
        )}
      </div>
    )

  const diff = aroundChanges(lineDiff(tune.was, file))
  // Lines in a fenced block (the Run block's commands), on each side
  const codeWas = codeLines(tune.was)
  const codeNow = codeLines(file)
  const changed = diff.some((line) => line && line.kind !== 'same')
  // A line no session is behind is not saved (saveTune refuses it too):
  // edit it or take it out. Its lines in the text, from 1, are marked.
  const left = new Set(unsourcedLeft(tune, file))
  const unsourced = left.size > 0
  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-6 overflow-y-auto px-6 py-4">
        <div className="flex min-h-0 flex-col gap-2">
          <p className="text-meta text-muted-foreground">{tune.why}</p>
          <Segmented
            label={t.view}
            value={show}
            onChange={setShow}
            options={[
              { value: 'changes', label: t.changes },
              { value: 'whole', label: t.whole },
            ]}
          />
          {show === 'changes' ? (
            changed ? (
              <ol
                aria-label={t.changes}
                className="overflow-x-auto rounded-md border border-input bg-background py-1.5 font-mono text-meta leading-relaxed"
              >
                {diff.map((line, i) =>
                  line === null ? (
                    <li
                      key={i}
                      className="px-3 text-muted-foreground"
                      aria-label={t.folded}
                    >
                      ⋯
                    </li>
                  ) : (
                    <li
                      key={i}
                      data-diff={line.kind}
                      data-unsourced={
                        (line.kind !== 'out' && left.has(line.now)) || undefined
                      }
                      className={cn(
                        'grid grid-cols-[1.25rem_1fr] px-3 whitespace-pre-wrap',
                        line.kind === 'out' &&
                          'bg-status-interrupted/10 text-muted-foreground line-through',
                        line.kind === 'in' && 'bg-primary/10',
                        line.kind !== 'out' &&
                          left.has(line.now) &&
                          'bg-status-interrupted/10 text-status-interrupted'
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="text-muted-foreground"
                      >
                        {line.kind === 'out'
                          ? '−'
                          : line.kind === 'in'
                            ? '+'
                            : ''}
                      </span>
                      <SkillLine
                        text={line.text || ' '}
                        code={
                          line.kind === 'out'
                            ? codeWas.get(line.was)
                            : codeNow.get(line.now)
                        }
                        className="justify-self-start"
                      />
                    </li>
                  )
                )}
              </ol>
            ) : (
              <p className="text-meta text-muted-foreground">{t.noChange}</p>
            )
          ) : (
            <textarea
              aria-label={t.whole}
              value={file}
              spellCheck={false}
              onChange={(event) => setFile(event.target.value)}
              rows={22}
              className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 font-mono text-meta leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40"
            />
          )}
        </div>
        <div className="flex flex-col gap-4">
          <LineSources lines={tune.lines} text={tune.text} edited={file} />
          <TakenOutList
            items={tune.takenOut}
            back={back}
            onPutBack={(item, i) => {
              setFile(file.replaceAll(item.placeholder, item.text))
              setBack([...back, i])
            }}
          />
        </div>
      </div>
      <footer className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-3.5">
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
          {t.notNow}
        </Button>
        {unsourced && (
          <span
            id="tune-unsourced"
            data-save-blocked
            className="text-meta text-muted-foreground"
          >
            {t.unsourcedBlocks}
          </span>
        )}
        <Button
          aria-describedby={unsourced ? 'tune-unsourced' : undefined}
          disabled={busy || !file.trim() || !changed || unsourced}
          onClick={async () => {
            setBusy(true)
            const failed = await tuning.save(skill, {
              from: tune.from,
              text: file,
            })
            setBusy(false)
            if (failed) setError(failed)
            else setSaved(tune.from + 1)
          }}
        >
          {t.saveAs(tune.from + 1)}
        </Button>
      </footer>
    </>
  )
}
