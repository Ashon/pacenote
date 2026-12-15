import { CLI_NAMES } from '@src/tasks/own-ai'
import {
  SKILL_NAME,
  SKILL_TOOLS,
  type FoundSkill,
  type SkillPlace,
  type SkillPlaceView,
  type SkillScope,
  type SkillTool,
  type SkillView,
} from '@src/skills/types'
import {
  ChevronRight,
  ExternalLink,
  Moon,
  Plus,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react'
import { useRef, useState } from 'react'
import type * as React from 'react'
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
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuMore,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { InlineError } from '@/components/ui/inline-error'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { SkeletonText } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { formatShortDay, homePath } from '@/lib/format'
import { useText } from '@/lib/i18n'
import { hasRunBlock } from '@/lib/skill-code'
import { useChangeSkills, useSkill, useSkills } from '@/lib/skills'
import { cn, go } from '@/lib/utils'
import { useYou } from '@/lib/you'
import { Page } from '../page'
import { TuneSheet, TuneWaiting } from './skill-review'
import { UsedInSessions, usesText } from './skill-uses'
import { text } from './skills-page.text'
import { YouTabs } from './you-tabs'

const skillHash = (name: string) => `#/you/skills/${encodeURIComponent(name)}`

/**
 * Skills: work you repeat, written down once, that Pacenote keeps and links
 * into Claude Code, Codex and opencode (src/skills). Each row says where it
 * applies, whether it is in use and how each tool has it; a skill opens in a
 * sheet over the list (#/you/skills/<name>) with its SKILL.md, its history
 * and its links. Yours from the tools' folders can be copied in, or a skill
 * written by hand.
 */
export function SkillsPage({ open }: { open?: string }) {
  const t = useText(text)
  const bridge = window.pacenoteDesktop?.skills
  const skills = useSkills()
  const change = useChangeSkills()
  const [importing, setImporting] = useState(false)
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<string>()
  const [error, setError] = useState<string>()
  const run = async (call: Promise<string | undefined>) => setError(await call)

  if (!bridge)
    return (
      <Page title={t.title}>
        <Intro />
        <p className="mt-6 text-copy text-muted-foreground">{t.desktopOnly}</p>
      </Page>
    )
  const view = skills.data
  const kept = view?.skills.filter((skill) => skill.state !== 'deleted') ?? []
  const past = view?.skills.filter((skill) => skill.state === 'deleted') ?? []
  const actions = (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={!view}
        onClick={() => setImporting(true)}
      >
        {t.importYours}
      </Button>
      <Button size="sm" disabled={!view} onClick={() => setCreating(true)}>
        <Plus />
        {t.newSkill}
      </Button>
    </>
  )

  return (
    <Page
      title={t.title}
      meta={view && kept.length > 0 && t.count(kept.length)}
      action={kept.length > 0 && actions}
    >
      <Intro />
      <InlineError
        error={error ?? (skills.error ? skills.error.message : undefined)}
        className="mt-4"
      />
      {!view ? (
        skills.isError ? null : (
          <ul className="mt-5" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="border-t border-border py-3.5">
                <SkeletonText className="text-copy" width="34%" />
                <SkeletonText className="mt-1.5 text-meta" width="62%" />
              </li>
            ))}
          </ul>
        )
      ) : kept.length === 0 ? (
        <div className="mt-5 flex flex-col items-start gap-3 border-t border-border py-8">
          <p className="text-copy">{t.empty}</p>
          <p className="-mt-2 text-body text-muted-foreground">{t.emptyHint}</p>
          <div className="flex gap-2">{actions}</div>
        </div>
      ) : (
        <ul className="mt-5">
          {kept.map((skill) => (
            <SkillRow
              key={skill.name}
              skill={skill}
              installed={installedTools(view.tools)}
              onError={setError}
              onDelete={() => setDeleting(skill.name)}
            />
          ))}
        </ul>
      )}
      {view && <RunGuide />}
      {past.length > 0 && (
        <PastSkills
          skills={past}
          onBack={(name) => void run(change.setState(name, 'in-use'))}
        />
      )}
      <SkillSheet name={open} installed={installedTools(view?.tools ?? [])} />
      <ImportSheet
        open={importing}
        found={view?.found ?? []}
        onClose={() => setImporting(false)}
      />
      <NewSkill
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(name) => {
          setCreating(false)
          go(skillHash(name))
        }}
      />
      <DeleteSkill
        name={deleting}
        onClose={() => setDeleting(undefined)}
        onDelete={async (name, why) => {
          const failed = await change.setState(name, 'deleted', why)
          if (!failed) setDeleting(undefined)
          return failed
        }}
      />
    </Page>
  )
}

function Intro() {
  const t = useText(text)
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
      <YouTabs value="skills" />
      <p className="text-body text-muted-foreground">{t.intro}</p>
    </div>
  )
}

/** Text with `code` in it: the code set as code */
function WithCode({ text: line }: { text: string }) {
  return line.split('`').map((part, i) =>
    i % 2 ? (
      <code key={i} className="rounded-sm bg-muted px-1 font-mono">
        {part}
      </code>
    ) : (
      part
    )
  )
}

/**
 * How a skill runs the same way each time: a Run block of exact commands
 * and Checks of what each should give, the shape your AI drafts and tunes
 * to; quiet, under the list, with the guide that says more
 */
export function RunGuide() {
  const t = useText(text)
  return (
    <section
      aria-label={t.runGuide}
      data-run-guide
      className="mt-6 rounded-xl bg-well px-4 py-3"
    >
      <h3 className="text-meta font-medium">{t.runGuide}</h3>
      <p className="mt-1 text-meta text-muted-foreground">
        <WithCode text={t.runGuideBody} />
      </p>
      <Button size="xs" variant="ghost" asChild className="mt-1 -ml-2">
        <a href={t.guideUrl} target="_blank" rel="noreferrer">
          {t.runGuideLink}
          <ExternalLink />
        </a>
      </Button>
    </section>
  )
}

/** A skill with no Run block: its steps are words, not exact commands */
function NoRunBlock({ skill }: { skill: string }) {
  const t = useText(text)
  const [open, setOpen] = useState(false)
  return (
    <p
      data-no-run
      className="mt-1 flex flex-wrap items-center gap-x-1 text-meta text-muted-foreground"
    >
      <WithCode text={t.noRun} />
      <Button
        size="xs"
        variant="ghost"
        className="text-foreground"
        onClick={() => setOpen(true)}
      >
        <Sparkles />
        {t.tuneIt}
      </Button>
      {open && <TuneSheet skill={skill} onClose={() => setOpen(false)} />}
    </p>
  )
}

/** The tools on this Mac, the ones a skill can be linked into */
export const installedTools = (
  tools: { tool: SkillTool; installed: boolean }[]
) => new Set(tools.filter((tool) => tool.installed).map((tool) => tool.tool))

/** What a tool's switch says beside it */
type ToolNoteKind = 'broken' | 'missing' | 'taken' | 'no-folder' | 'via-claude'

/** A tool's places for a skill, and how they stand taken together */
function toolOf(skill: SkillView, tool: SkillTool, installed: Set<SkillTool>) {
  const places = skill.places.filter((place) => place.tool === tool)
  if (
    !installed.has(tool) ||
    places.length === 0 ||
    places.every((place) => place.health === 'no-tool')
  )
    return undefined
  const has = (...health: SkillPlaceView['health'][]) =>
    places.filter((place) => health.includes(place.health))
  const note: ToolNoteKind | undefined =
    has('broken').length > 0
      ? 'broken'
      : has('missing').length > 0
        ? 'missing'
        : has('taken').length > 0
          ? 'taken'
          : places.every((place) => place.health === 'no-folder')
            ? 'no-folder'
            : places.every((place) => place.health === 'via-claude')
              ? 'via-claude'
              : undefined
  return {
    places,
    on: has('linked', 'broken', 'missing', 'via-claude').length > 0,
    note,
    /** Places a link can go now, and the ones Pacenote linked */
    free: has('off'),
    linked: has('linked', 'broken', 'missing'),
  }
}

/** A place as the sheet names it: All your work, or the repository */
function PlaceName({ place }: { place: SkillPlace }) {
  const t = useText(text)
  return place.kind === 'user' ? (
    <>{t.allYourWork}</>
  ) : (
    <span className="font-mono">{place.repo}</span>
  )
}

function ScopeChip({ skill }: { skill: SkillView }) {
  const t = useText(text)
  return (
    <span className="rounded-full bg-muted px-2 py-px text-caption text-foreground/80">
      {skill.scope.kind === 'all' ? t.allProjects : skill.areaName}
    </span>
  )
}

function StatePill({ skill }: { skill: SkillView }) {
  const t = useText(text)
  if (skill.state === 'in-use')
    return (
      <Pill tone="primary" className="text-caption">
        <span className="size-1.5 rounded-full bg-primary" />
        {t.inUse}
      </Pill>
    )
  if (skill.state === 'resting')
    return (
      <Pill className="text-caption text-muted-foreground">
        <Moon className="size-3" />
        {t.resting}
      </Pill>
    )
  return <Pill className="text-caption text-muted-foreground">{t.draft}</Pill>
}

function SkillRow({
  skill,
  installed,
  onError,
  onDelete,
}: {
  skill: SkillView
  installed: Set<SkillTool>
  onError: (error: string | undefined) => void
  onDelete: () => void
}) {
  const t = useText(text)
  const u = useText(usesText)
  const change = useChangeSkills()
  return (
    <li data-skill-row={skill.name} className="border-t border-border py-3.5">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={skillHash(skill.name)}
              className={cn(
                'rounded-sm font-mono text-copy font-semibold outline-none hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50',
                skill.state === 'resting' && 'text-muted-foreground'
              )}
            >
              {skill.name}
            </a>
            <ScopeChip skill={skill} />
            <StatePill skill={skill} />
            {skill.uses30 > 0 && (
              <span data-uses30 className="text-meta text-muted-foreground">
                {u.uses30(skill.uses30)}
              </span>
            )}
          </div>
          <p className="mt-1 line-clamp-2 text-meta text-muted-foreground">
            {skill.description}
          </p>
          <ToolLine skill={skill} installed={installed} onError={onError} />
        </div>
        <DropdownMenu>
          <DropdownMenuMore label={t.moreFor(skill.name)} />
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => go(skillHash(skill.name))}>
              {t.open}
            </DropdownMenuItem>
            {skill.state === 'in-use' && (
              <DropdownMenuItem
                title={t.restHint}
                onSelect={() =>
                  void change.setState(skill.name, 'resting').then(onError)
                }
              >
                {t.rest}
              </DropdownMenuItem>
            )}
            {skill.state === 'resting' && (
              <DropdownMenuItem
                onSelect={() =>
                  void change.setState(skill.name, 'in-use').then(onError)
                }
              >
                {t.useAgain}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onDelete}>{t.delete}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  )
}

/** Each tool on this Mac with its switch and how it has the skill */
export function ToolLine({
  skill,
  installed,
  onError,
}: {
  skill: SkillView
  installed: Set<SkillTool>
  onError: (error: string | undefined) => void
}) {
  const t = useText(text)
  const change = useChangeSkills()
  const [busy, setBusy] = useState(false)
  const tools = SKILL_TOOLS.flatMap((tool) => {
    const state = toolOf(skill, tool, installed)
    return state ? [{ tool, ...state }] : []
  })
  if (tools.length === 0) return null
  const turn = async (tool: (typeof tools)[number], on: boolean) => {
    setBusy(true)
    let failed: string | undefined
    for (const place of on ? tool.free : tool.linked) {
      failed = await (on ? change.install : change.uninstall)(
        skill.name,
        tool.tool,
        place.place
      )
      if (failed) break
    }
    onError(failed)
    setBusy(false)
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5">
      {tools.map((tool) => (
        <span
          key={tool.tool}
          data-skill-tool={tool.tool}
          className="flex items-center gap-2 text-meta"
        >
          <ToolMark tool={tool.tool} className="size-3.5" />
          <span>{CLI_NAMES[tool.tool]}</span>
          <Switch
            checked={tool.on}
            disabled={
              busy ||
              tool.note === 'via-claude' ||
              tool.note === 'no-folder' ||
              (!tool.on && tool.free.length === 0)
            }
            label={t.toolFor(CLI_NAMES[tool.tool], skill.name)}
            onChange={(on) => void turn(tool, on)}
          />
          <ToolNote
            note={tool.note}
            onRepair={() => void change.repair(skill.name).then(onError)}
          />
        </span>
      ))}
    </div>
  )
}

function ToolNote({
  note,
  onRepair,
}: {
  note: ToolNoteKind | undefined
  onRepair: () => void
}) {
  const t = useText(text)
  if (!note) return null
  if (note === 'broken' || note === 'missing')
    return (
      <span className="flex items-center gap-1.5 text-status-interrupted">
        {note === 'broken' ? t.broken : t.missing}
        <Button size="xs" variant="outline" onClick={onRepair}>
          {t.repair}
        </Button>
      </span>
    )
  return (
    <span
      className={cn(
        'text-muted-foreground',
        note === 'taken' && 'text-status-interrupted'
      )}
    >
      {note === 'taken'
        ? t.taken
        : note === 'no-folder'
          ? t.notOnMac
          : t.viaClaude}
    </span>
  )
}

/** Deleted skills, folded under the list, each with when and why */
function PastSkills({
  skills,
  onBack,
}: {
  skills: SkillView[]
  onBack: (name: string) => void
}) {
  const t = useText(text)
  const [open, setOpen] = useState(false)
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="mt-2 border-t border-border pt-3"
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="group flex items-center gap-2 rounded-sm text-body text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <ChevronRight
            aria-hidden="true"
            className={cn('size-4 transition-transform', open && 'rotate-90')}
          />
          {t.past} · {t.pastCount(skills.length)}
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-2 pl-6">
          {skills.map((skill) => (
            <li
              key={skill.name}
              data-past-skill={skill.name}
              className="flex items-center gap-3 py-1.5 text-body"
            >
              <span className="font-mono text-muted-foreground">
                {skill.name}
              </span>
              <span className="min-w-0 flex-1 truncate text-meta text-muted-foreground">
                {[
                  skill.deletedAt &&
                    t.deletedOn(formatShortDay(skill.deletedAt)),
                  skill.deletedWhy,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => onBack(skill.name)}
              >
                <Undo2 />
                {t.bringBack}
              </Button>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** A sheet's top: its title and Close */
function SheetHeader({ children }: { children: React.ReactNode }) {
  const t = useText(text)
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border pr-2 pl-6">
      <DialogTitle className="min-w-0 truncate text-body font-semibold">
        {children}
      </DialogTitle>
      <span className="flex-1" />
      <DialogClose asChild>
        <Button size="icon-sm" variant="ghost" aria-label={t.close}>
          <X />
        </Button>
      </DialogClose>
    </header>
  )
}

/** One skill over the list, while the address names it */
function SkillSheet({
  name,
  installed,
}: {
  name?: string
  installed: Set<SkillTool>
}) {
  // What it showed stays while it slides out
  const shown = useRef(name)
  if (name) shown.current = name
  return (
    <Dialog
      open={Boolean(name)}
      onOpenChange={(next) => {
        if (!next) go('#/you/skills')
      }}
    >
      <DialogContent
        variant="sheet"
        aria-describedby={undefined}
        className="w-[44rem]"
      >
        <SheetHeader>
          <span className="font-mono">{shown.current}</span>
        </SheetHeader>
        {shown.current && (
          <SkillBody
            key={shown.current}
            name={shown.current}
            installed={installed}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

/**
 * SKILL.md as you were editing it, by skill, while the app is open: closing
 * the sheet keeps it, and it is there again when the skill opens
 */
const drafts = new Map<string, string>()

function SkillBody({
  name,
  installed,
}: {
  name: string
  installed: Set<SkillTool>
}) {
  const t = useText(text)
  const detail = useSkill(name)
  const change = useChangeSkills()
  const [draft, keepDraft] = useState(() => drafts.get(name))
  const setDraft = (next: string | undefined) => {
    if (next === undefined) drafts.delete(name)
    else drafts.set(name, next)
    keepDraft(next)
  }
  const [saved, setSaved] = useState<number>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const data = detail.data
  if (!data)
    return (
      <div className="px-6 py-5">
        {detail.error ? (
          <InlineError error={detail.error.message} />
        ) : (
          <p className="text-body text-muted-foreground">{t.loading}</p>
        )}
      </div>
    )
  const { skill } = data
  const value = draft ?? data.text
  const act = async (call: Promise<string | undefined>) => {
    setBusy(true)
    const failed = await call
    setError(failed)
    setBusy(false)
    return failed
  }
  const origin = skill.origin
  const made = formatShortDay(skill.createdAt)
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="flex flex-col gap-5 px-6 py-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ScopeChip skill={skill} />
            <StatePill skill={skill} />
            <span className="text-meta text-muted-foreground">
              {t.version(skill.version)}
            </span>
          </div>
          <p className="mt-2 text-body text-muted-foreground">
            {skill.description}
          </p>
        </div>
        <TuneWaiting skill={skill} />
        <InlineError error={error} />
        <section aria-label={t.tools} className="rounded-xl bg-well px-4 py-3">
          <h3 className="text-meta text-muted-foreground">{t.tools}</h3>
          <ul className="mt-1.5 flex flex-col">
            {SKILL_TOOLS.flatMap(
              (tool) =>
                toolOf(skill, tool, installed)?.places.map((place) => (
                  <li
                    key={`${tool} ${place.place.kind === 'repo' ? place.place.repo : ''}`}
                    data-skill-place={tool}
                    className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 py-1.5 text-body"
                  >
                    <ToolMark tool={tool} className="size-4" />
                    <span className="w-24 shrink-0">{CLI_NAMES[tool]}</span>
                    <span className="min-w-0 flex-1 truncate text-meta text-muted-foreground">
                      <PlaceName place={place.place} />
                      {place.path && (
                        <span className="ml-2 font-mono">
                          {homePath(place.path)}
                        </span>
                      )}
                    </span>
                    <ToolNote
                      note={
                        place.health === 'linked' ||
                        place.health === 'off' ||
                        place.health === 'no-tool'
                          ? undefined
                          : place.health
                      }
                      onRepair={() => void act(change.repair(skill.name))}
                    />
                    <Switch
                      checked={[
                        'linked',
                        'broken',
                        'missing',
                        'via-claude',
                      ].includes(place.health)}
                      disabled={
                        busy ||
                        !['linked', 'broken', 'missing', 'off'].includes(
                          place.health
                        )
                      }
                      label={t.toolFor(CLI_NAMES[tool], skill.name)}
                      onChange={(on) =>
                        void act(
                          (on ? change.install : change.uninstall)(
                            skill.name,
                            tool,
                            place.place
                          )
                        )
                      }
                    />
                  </li>
                )) ?? []
            )}
          </ul>
        </section>
        <section aria-label={t.skillFile}>
          <div className="flex items-baseline gap-2.5">
            <h3 className="text-section">{t.skillFile}</h3>
            <span className="text-meta text-muted-foreground">
              {t.skillFileHint}
            </span>
          </div>
          {!skill.tune && !hasRunBlock(value) && (
            <NoRunBlock skill={skill.name} />
          )}
          <textarea
            aria-label={t.skillFile}
            value={value}
            spellCheck={false}
            onChange={(event) => {
              setDraft(event.target.value)
              setSaved(undefined)
            }}
            rows={14}
            className="mt-2 w-full resize-y rounded-md border border-input bg-background px-3 py-2 font-mono text-meta leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40"
          />
          <div className="mt-2 flex items-center gap-3">
            <Button
              size="sm"
              disabled={busy || draft === undefined || draft === data.text}
              onClick={async () => {
                const failed = await act(change.edit(skill.name, value))
                if (!failed) {
                  setDraft(undefined)
                  setSaved(skill.version + 1)
                }
              }}
            >
              {t.save}
            </Button>
            {saved && (
              <span role="status" className="text-meta text-muted-foreground">
                {t.saved(saved)}
              </span>
            )}
            {draft !== undefined && draft !== data.text && (
              <>
                <span className="text-meta text-muted-foreground">
                  {t.notSaved}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setDraft(undefined)}
                >
                  {t.throwAway}
                </Button>
              </>
            )}
          </div>
        </section>
        <UsedInSessions name={skill.name} />
        <section aria-label={t.history}>
          <h3 className="text-section">{t.history}</h3>
          <ul className="mt-1.5">
            {[...skill.history]
              .sort((a, b) => b.version - a.version)
              .map((version) => (
                <li
                  key={version.version}
                  data-skill-version={version.version}
                  className="flex items-center gap-3 border-t border-border py-1.5 text-body"
                >
                  <span className="w-8 font-medium tabular-nums">
                    {t.version(version.version)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-meta text-muted-foreground">
                    {[
                      formatShortDay(version.at),
                      version.by === 'you' ? t.byYou : t.byPace,
                      version.why,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {version.version === skill.version ? (
                    <span className="text-meta text-muted-foreground">
                      {t.now}
                    </span>
                  ) : (
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={busy}
                      onClick={async () => {
                        if (
                          !(await act(
                            change.revert(skill.name, version.version)
                          ))
                        )
                          setDraft(undefined)
                      }}
                    >
                      <Undo2 />
                      {t.revert}
                    </Button>
                  )}
                </li>
              ))}
          </ul>
        </section>
        <p className="text-meta text-muted-foreground">
          {t.origin}:{' '}
          {origin.kind === 'manual'
            ? t.manual(made)
            : origin.kind === 'imported'
              ? t.imported(made, homePath(origin.from))
              : t.fromRecap(made, origin.week)}
        </p>
      </div>
    </ScrollArea>
  )
}

/** Your own skills found in the tools' folders, to copy in */
function ImportSheet({
  open,
  found,
  onClose,
}: {
  open: boolean
  found: FoundSkill[]
  onClose: () => void
}) {
  const t = useText(text)
  const change = useChangeSkills()
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent variant="sheet" className="w-[40rem]">
        <SheetHeader>{t.importTitle}</SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <div className="px-6 py-5">
            <DialogDescription className="text-body text-muted-foreground">
              {t.importIntro}
            </DialogDescription>
            <InlineError error={error} className="mt-3" />
            {found.length === 0 ? (
              <p className="mt-5 border-t border-border py-6 text-copy text-muted-foreground">
                {t.importNone}
              </p>
            ) : (
              <ul className="mt-4">
                {found.map((skill) => (
                  <li
                    key={homePath(skill.path)}
                    data-found-skill={skill.name}
                    className="flex items-start gap-3 border-t border-border py-3"
                  >
                    <ToolMark tool={skill.tool} className="mt-1 size-4" />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-mono text-copy font-semibold">
                          {skill.name}
                        </span>
                        <span className="text-meta text-muted-foreground">
                          {skill.repo ?? t.userFolder(CLI_NAMES[skill.tool])}
                        </span>
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-meta text-muted-foreground">
                        {skill.description}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-caption text-muted-foreground">
                        {homePath(skill.path)}
                      </p>
                    </div>
                    {skill.kept ? (
                      <span className="pt-1 text-meta text-muted-foreground">
                        {t.kept}
                      </span>
                    ) : (
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={busy !== undefined}
                        onClick={async () => {
                          setBusy(skill.path)
                          setError(await change.import(skill.path))
                          setBusy(undefined)
                        }}
                      >
                        {t.import}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}

/** A skill written by hand: its name, what it is for, where, and its steps */
function NewSkill({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: (name: string) => void
}) {
  const t = useText(text)
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="w-[34rem] max-w-[calc(100vw-2rem)] gap-4 p-6"
      >
        <DialogTitle className="text-section">{t.newTitle}</DialogTitle>
        {open && <NewSkillForm onCancel={onClose} onCreated={onCreated} />}
      </DialogContent>
    </Dialog>
  )
}

function NewSkillForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void
  onCreated: (name: string) => void
}) {
  const t = useText(text)
  const you = useYou()
  const change = useChangeSkills()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [area, setArea] = useState('all')
  const [body, setBody] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const areas = (you.data?.areas ?? [])
    .filter((each) => each.state === 'active')
    .map((each) => ({
      id: each.id,
      name: each.name,
      repos: each.parts
        .filter((part) => part.kind === 'repo')
        .map((part) => part.id),
    }))
    .filter((each) => each.repos.length > 0)
  const badName = name !== '' && !SKILL_NAME.test(name)
  const scopeOf = (): SkillScope => {
    const chosen = areas.find((each) => each.id === area)
    return chosen
      ? { kind: 'area', area: chosen.id, repos: chosen.repos }
      : { kind: 'all' }
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (event) => {
        event.preventDefault()
        setBusy(true)
        const failed = await change.create({
          name,
          description: description.trim(),
          text: body,
          scope: scopeOf(),
        })
        setBusy(false)
        if (failed) setError(failed)
        else onCreated(name)
      }}
    >
      <Field
        label={t.name}
        hint={
          badName ? (
            <span role="alert" className="text-status-failed">
              {t.badName}
            </span>
          ) : (
            t.nameHint
          )
        }
      >
        <Input
          value={name}
          autoFocus
          spellCheck={false}
          aria-invalid={badName || undefined}
          onChange={(event) => setName(event.target.value.trim())}
          className="font-mono"
        />
      </Field>
      <Field label={t.description} hint={t.descriptionHint}>
        <Input
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>
      <Field label={t.scope}>
        <select
          value={area}
          onChange={(event) => setArea(event.target.value)}
          className="h-8 w-full rounded-md border border-input bg-background px-2 text-copy outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <option value="all">{t.allProjects}</option>
          {areas.map((each) => (
            <option key={each.id} value={each.id}>
              {each.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t.text}>
        <textarea
          value={body}
          rows={7}
          placeholder={t.textPlaceholder}
          onChange={(event) => setBody(event.target.value)}
          className="w-full resize-y rounded-md border border-input bg-background px-2.5 py-2 font-mono text-meta leading-relaxed outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40"
        />
      </Field>
      <InlineError error={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t.cancel}
        </Button>
        <Button
          type="submit"
          disabled={
            busy ||
            !SKILL_NAME.test(name) ||
            !description.trim() ||
            !body.trim()
          }
        >
          {t.create}
        </Button>
      </div>
    </form>
  )
}

function Field({
  label,
  hint,
  children,
}: {
  label: string
  /** Under it, or why what is in it will not do */
  hint?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1.5">
        <span className="text-meta font-medium text-muted-foreground">
          {label}
        </span>
        {children}
      </label>
      {hint && <span className="text-meta text-muted-foreground">{hint}</span>}
    </div>
  )
}

/** Delete: asks why, and says where it goes */
function DeleteSkill({
  name,
  onClose,
  onDelete,
}: {
  name?: string
  onClose: () => void
  onDelete: (name: string, why?: string) => Promise<string | undefined>
}) {
  const t = useText(text)
  const shown = useRef(name)
  if (name) shown.current = name
  const [why, setWhy] = useState('')
  const [error, setError] = useState<string>()
  return (
    <Dialog
      open={Boolean(name)}
      onOpenChange={(next) => {
        if (!next) {
          onClose()
          setWhy('')
          setError(undefined)
        }
      }}
    >
      <DialogContent className="w-[28rem] max-w-[calc(100vw-2rem)] gap-3 p-6">
        <DialogTitle className="text-section">
          {t.deleteTitle(shown.current ?? '')}
        </DialogTitle>
        <DialogDescription className="text-body text-muted-foreground">
          {t.deleteBody}
        </DialogDescription>
        <label className="flex flex-col gap-1.5">
          <span className="text-meta font-medium text-muted-foreground">
            {t.why}
          </span>
          <Input
            value={why}
            placeholder={t.whyPlaceholder}
            onChange={(event) => setWhy(event.target.value)}
          />
        </label>
        <InlineError error={error} />
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="ghost">{t.cancel}</Button>
          </DialogClose>
          <Button
            onClick={async () => {
              if (!shown.current) return
              const failed = await onDelete(
                shown.current,
                why.trim() || undefined
              )
              setError(failed)
              if (!failed) setWhy('')
            }}
          >
            {t.deleteConfirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
