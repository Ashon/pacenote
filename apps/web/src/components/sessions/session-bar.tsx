import type { SessionTalk } from '@src/sessions/types'
import { Copy, GitFork, Power } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuMore,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { InlineError } from '@/components/ui/inline-error'
import { remoteMac } from '@/lib/desktop'
import { useText } from '@/lib/i18n'
import { canShow } from '@/lib/session-rows'
import { useSessionActions } from '@/lib/sessions'
import { ShowButton, whereName } from './session-open'
import { text } from './session-page.text'
import { text as listText } from './sessions-page.text'
import { resumeCommand } from '../tasks/task-sessions'
import { MessageBox } from './session-composer'

/**
 * A Claude Code session open somewhere else (V4): you type there, or
 * continue in a copy run here, which opens in its place
 */
export function Elsewhere({ talk }: { talk: SessionTalk }) {
  const t = useText(text)
  const l = useText(listText)
  const act = useSessionActions(talk.row.id)
  const [copying, setCopying] = useState(false)
  if (copying)
    return (
      <div className="flex flex-col gap-2">
        <p className="text-meta text-muted-foreground">{t.copyLead}</p>
        <MessageBox
          autoFocus
          placeholder={t.placeholder.copy}
          sendLabel={t.copyHere}
          onSend={async (said) => {
            const copy = await act.copy(said)
            if ('id' in copy && copy.id) {
              window.location.hash = `#/sessions/${encodeURIComponent(copy.id)}`
              return undefined
            }
            return copy.error
          }}
          tools={
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => setCopying(false)}
            >
              {t.cancel}
            </Button>
          }
        />
      </div>
    )
  const where = whereName(talk.row, l)
  // In the Claude app or a terminal, on a turn or with work in the
  // background: here once it is done
  const moves = talk.row.where === 'claude-app' || talk.row.where === 'terminal'
  const background = moves && !!talk.row.background
  return (
    <Bar
      title={
        background
          ? t.backgroundThereTitle(where)
          : moves
            ? t.busyThereTitle(where)
            : t.elseTitle(where)
      }
      lead={
        background
          ? t.backgroundThereLead
          : moves
            ? t.busyThereLead
            : t.elseLead
      }
    >
      <SessionButtons talk={talk} />
      <Button size="sm" variant="outline" onClick={() => setCopying(true)}>
        <GitFork />
        {t.copyHere}
      </Button>
    </Bar>
  )
}

/** A note in the composer's place, with what you can do instead */
export function Bar({
  title,
  lead,
  children,
}: {
  title: string
  lead: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2 rounded-[14px] bg-well px-4 py-3.5">
      <p className="text-section">{title}</p>
      <p className="text-meta text-muted-foreground">{lead}</p>
      {children && <div className="mt-1 flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

/**
 * Where it runs, when Pacenote can take you there: on the Mac, not from a
 * device of yours, which talks to it here
 */
export function SessionButtons({ talk }: { talk: SessionTalk }) {
  const [error, setError] = useState<string>()
  if (remoteMac() || !canShow(talk.row)) return null
  return (
    <>
      <ShowButton s={talk.row} onError={setError} size="sm" />
      <InlineError error={error} className="basis-full" />
    </>
  )
}

/**
 * The session's other buttons: where it runs, its resume command, and,
 * for one Pacenote runs, ending its run here. A device of yours has the last
 * alone: the first two are the Mac's own terminal and apps. On the Mac,
 * Close beside it ends the run.
 */
export function SessionMenu({ talk }: { talk: SessionTalk }) {
  const t = useText(text)
  const l = useText(listText)
  const act = useSessionActions(talk.row.id)
  const { row } = talk
  const command = `${resumeCommand(row.tool)} ${row.session}`
  const onMac = !remoteMac()
  const show = onMac && canShow(row)
  // Where Close is (session-wrap.tsx), it ends the run too
  const running = talk.live && row.where === 'pacenote' && !act.close
  if (!onMac && !running) return null
  return (
    <DropdownMenu>
      <DropdownMenuMore label={t.more} />
      <DropdownMenuContent align="end">
        {show && (
          <DropdownMenuItem
            onSelect={() => void window.pacenoteDesktop?.sessions.open(row.id)}
          >
            {row.where === 'terminal'
              ? l.openIn.terminal(row.terminal)
              : l.openIn[row.where]}
          </DropdownMenuItem>
        )}
        {onMac && (
          <DropdownMenuItem
            onSelect={() => void navigator.clipboard.writeText(command)}
          >
            <Copy />
            {l.copyResume(
              `${resumeCommand(row.tool)} ${row.session.slice(0, 8)}…`
            )}
          </DropdownMenuItem>
        )}
        {running && (
          <>
            {onMac && <DropdownMenuSeparator />}
            <DropdownMenuItem onSelect={() => void act.end()}>
              <Power />
              {t.endHere}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
