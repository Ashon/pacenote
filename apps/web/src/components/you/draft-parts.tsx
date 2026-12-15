import { CLI_NAMES, cliOrder, type OwnCli } from '@src/tasks/own-ai'
import type { TakenOut } from '@src/skills/types'
import { RotateCcw, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PaceSpinner } from '@/components/pace-spinner'
import { Button } from '@/components/ui/button'
import { useText } from '@/lib/i18n'
import { codeLines, type CodeKind } from '@/lib/skill-code'
import { cn } from '@/lib/utils'
import { text } from './repeated-work.text'

/** The CLI your AI runs first now, to say who writes */
export function useWriter(): OwnCli | undefined {
  const [writer, setWriter] = useState<OwnCli>()
  useEffect(() => {
    void window.pacenoteDesktop?.ai.now().then((now) => {
      if (now) setWriter(cliOrder(now.chosen, now.fallback, now.state)[0])
    })
  }, [])
  return writer
}

/** While your AI writes a SKILL.md: who, and lines being written */
export function WritingBlock() {
  const t = useText(text)
  const writer = useWriter()
  return (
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
  )
}

/**
 * A SKILL.md line as text, a command in a fenced block set as code and its
 * fence quiet, so the Run block reads as the commands it is
 */
export function SkillLine({
  text: line,
  code,
  className,
}: {
  text: string
  code?: CodeKind
  className?: string
}) {
  if (!code) return <span className={className}>{line}</span>
  return (
    <span
      data-code={code}
      className={cn(
        className,
        code === 'fence' ? 'text-muted-foreground' : 'rounded-sm bg-muted px-1'
      )}
    >
      {line}
    </span>
  )
}

/** Where each line of a written SKILL.md came from */
export function LineSources({
  lines,
  text: file,
  edited,
}: {
  lines: { line: number; from: string; unsourced?: true }[]
  /** The text the line numbers are of, as written */
  text: string
  /** The text as you changed it: a line no longer in it is marked */
  edited?: string
}) {
  const t = useText(text)
  const of = file.split('\n')
  const code = codeLines(file)
  const now = new Set(edited?.split('\n').map((line) => line.trim()))
  const changed = (line: number) =>
    edited !== undefined && !now.has(of[line - 1]?.trim() ?? '')
  return (
    <section aria-label={t.sources}>
      <h4 className="text-meta font-medium text-muted-foreground">
        {t.sources}
      </h4>
      <ul className="mt-1.5 flex flex-col gap-1.5 rounded-xl bg-well px-3 py-2.5">
        {lines.map((source) => (
          <li
            key={source.line}
            data-draft-line={source.line}
            data-unsourced={source.unsourced || undefined}
            data-changed={changed(source.line) || undefined}
            className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-2.5 text-meta"
          >
            <span className="min-w-0 truncate" title={t.line(source.line)}>
              <SkillLine
                text={of[source.line - 1]?.trim() || t.line(source.line)}
                code={code.get(source.line)}
                className={cn(
                  'font-mono',
                  changed(source.line) && 'text-muted-foreground line-through'
                )}
              />
            </span>
            {changed(source.line) ? (
              <span className="text-muted-foreground">{t.changedByYou}</span>
            ) : source.unsourced ? (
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
  )
}

/** A token's ends, so it can be told which one without showing it */
const mask = (token: string) =>
  token.length > 8
    ? `${token.slice(0, 4)}${'•'.repeat(8)}${token.slice(-4)}`
    : '•'.repeat(token.length)

/** What the writer took out of a SKILL.md, each to put back but tokens */
export function TakenOutList({
  items,
  back,
  onPutBack,
}: {
  items: TakenOut[]
  /** The ones put back already, by index */
  back: number[]
  onPutBack: (item: TakenOut, index: number) => void
}) {
  const t = useText(text)
  // One placeholder can stand on more than one line: putting it back puts
  // all of them back
  const isBack = (item: TakenOut) =>
    back.some((j) => items[j]?.placeholder === item.placeholder)
  return (
    <section aria-label={t.takenOut}>
      <h4 className="text-meta font-medium text-muted-foreground">
        {t.takenOut}
      </h4>
      {items.length === 0 ? (
        <p className="mt-1 text-meta text-muted-foreground">
          {t.nothingTakenOut}
        </p>
      ) : (
        <>
          <p className="mt-0.5 text-meta text-muted-foreground">
            {t.takenOutHint}
          </p>
          <ul className="mt-1.5 flex flex-col gap-1">
            {items.map((item, i) => (
              <li
                key={i}
                data-taken-out={item.kind}
                className="flex items-center gap-2.5 text-meta"
              >
                <span
                  className={cn(
                    'truncate font-mono',
                    isBack(item) && 'text-muted-foreground'
                  )}
                >
                  {item.kind === 'token' ? mask(item.text) : item.text}
                </span>
                <span className="min-w-0 flex-1 text-muted-foreground">
                  {t.kinds[item.kind]}
                </span>
                {item.kind !== 'token' && !isBack(item) && (
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => onPutBack(item, i)}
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
  )
}
