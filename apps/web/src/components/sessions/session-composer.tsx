import { IMAGE_TYPES, IMAGES_MAX } from '@src/sessions/images'
import { modelLabel } from '@src/sessions/live'
import type {
  SessionLive,
  CodexMode,
  HostTool,
  SessionMode,
  SessionTalk,
} from '@src/sessions/types'
import { CLI_NAMES } from '@src/tasks/own-ai'
import {
  ArrowUp,
  Check,
  ChevronDown,
  ImagePlus,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react'
import {
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type ReactNode,
} from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { InlineError } from '@/components/ui/inline-error'
import { remoteMac } from '@/lib/desktop'
import { useText } from '@/lib/i18n'
import { usePhone } from '@/lib/phone'
import {
  attachImage,
  imageFiles,
  imageUrl,
  type Attached,
} from '@/lib/session-images'
import { useSessionActions } from '@/lib/sessions'
import { cn } from '@/lib/utils'
import { whereName } from './session-open'
import { text } from './session-page.text'
import { text as listText } from './sessions-page.text'

/** Enter right after a word is put together ends it (Safari), not sends */
const COMPOSED_MS = 500

/** A message being written, by session: in memory only, never on disk */
const drafts = new Map<string, string>()
/** And the images you attached to it, the same way */
const imageDrafts = new Map<string, Attached[]>()

/**
 * Where you type to a session here: sent at once, read by Claude Code once
 * the step it is on is done; while it asks, what to do instead of that. One
 * resting in the Claude app or a terminal moves here as you send
 */
export function Composer({
  talk,
  onSend,
}: {
  talk: SessionTalk
  /** As you send: what you sent comes in sight */
  onSend: () => void
}) {
  const t = useText(text)
  const l = useText(listText)
  const act = useSessionActions(talk.row.id)
  const live = talk.live
  const tool: HostTool = talk.row.tool === 'codex' ? 'codex' : 'claude'
  const by = CLI_NAMES[talk.row.tool]
  const box = (
    <MessageBox
      draftKey={talk.row.id}
      tool={tool}
      placeholder={
        live?.ask
          ? t.placeholder.ask
          : live?.busy
            ? t.placeholder.busy(by)
            : live
              ? t.placeholder.idle(by)
              : t.placeholder.resume
      }
      // Images go with a message, not with an answer to what it asks
      attach={Boolean(window.pacenoteDesktop?.sessions?.attach) && !live?.ask}
      onSend={(said, images) => {
        onSend()
        return live?.ask
          ? act.answer(live.ask.id, 'deny', said)
          : act.send(said, images)
      }}
      tools={
        live?.mode && (
          <ModePicker
            tool={tool}
            mode={live.mode}
            onPick={(mode) => act.mode(mode)}
          />
        )
      }
      gauge={live?.context && <ContextGauge live={live} by={by} />}
      stop={live?.busy ? () => act.stop() : undefined}
    />
  )
  if (talk.typeIn !== 'move') return box
  const where = whereName(talk.row, l)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-meta text-muted-foreground">
        {talk.row.where === 'claude-app'
          ? t.moveFromApp(where)
          : t.moveFromTerminal(where)}
      </p>
      {box}
    </div>
  )
}

/**
 * A message to send, the composer's box: Enter sends, Shift+Enter a line.
 * With attach, images go with it: picked, pasted or dropped on it
 */
export function MessageBox({
  placeholder,
  onSend,
  attach,
  tools,
  gauge,
  stop,
  autoFocus,
  sendLabel,
  draftKey,
  tool = 'claude',
}: {
  placeholder: string
  /** Sends it, with the images attached; what went wrong, or nothing */
  onSend: (said: string, images: Attached[]) => Promise<string | undefined>
  /** Whether images go with it (session-images.ts) */
  attach?: boolean
  tools?: ReactNode
  /** How full its context is, at the end of the tools */
  gauge?: ReactNode
  /** Stops the turn it is on (Esc) */
  stop?: () => Promise<string | undefined>
  autoFocus?: boolean
  sendLabel?: string
  /** Keeps what you write while you look at another page, in memory */
  draftKey?: string
  /** What runs it, for the line under the box */
  tool?: HostTool
}) {
  const t = useText(text)
  const mac = remoteMac()
  const foot = mac ? t.footOn(mac, CLI_NAMES[tool]) : t.foot[tool]
  // A phone keeps its screen for the talk: where it runs is in Settings
  const phone = usePhone()
  const [message, setMessageNow] = useState(
    () => (draftKey && drafts.get(draftKey)) || ''
  )
  const setMessage = (said: string) => {
    setMessageNow(said)
    if (!draftKey) return
    if (said) drafts.set(draftKey, said)
    else drafts.delete(draftKey)
  }
  const [images, setImagesNow] = useState<Attached[]>(
    () => (draftKey && imageDrafts.get(draftKey)) || []
  )
  const setImages = (change: (old: Attached[]) => Attached[]) =>
    setImagesNow((old) => {
      const next = change(old)
      if (draftKey)
        if (next.length) imageDrafts.set(draftKey, next)
        else imageDrafts.delete(draftKey)
      return next
    })
  const [dragging, setDragging] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string>()
  /** When a word was last put together (Korean, Japanese, Chinese) */
  const composed = useRef(0)
  /** Images picked, pasted or dropped: made small enough, up to the most */
  const add = async (files: readonly File[]) => {
    if (!files.length) return
    setError(undefined)
    const room = IMAGES_MAX - images.length
    if (files.length > room) setError(t.tooManyImages(IMAGES_MAX))
    for (const file of files.slice(0, Math.max(0, room))) {
      const image = await attachImage(file, file.name)
      if ('refused' in image)
        setError(image.refused === 'kind' ? t.imageKind : t.imageSize)
      else setImages((old) => (old.length < IMAGES_MAX ? [...old, image] : old))
    }
  }
  const sent = attach ? images : []
  const send = () => {
    const said = message.trim()
    if ((!said && !sent.length) || sending) return
    setSending(true)
    setError(undefined)
    void onSend(said, sent).then((failed) => {
      setSending(false)
      if (failed) setError(failed)
      else {
        setMessage('')
        if (sent.length) setImages(() => [])
      }
    })
  }
  const files = (event: DragEvent) =>
    attach && event.dataTransfer.types.includes('Files')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    send()
  }
  return (
    <form onSubmit={submit}>
      <div
        onDragOver={(event) => {
          if (!files(event)) return
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(event) => {
          // Only when it leaves the box, not one of its parts
          if (!event.currentTarget.contains(event.relatedTarget as Node))
            setDragging(false)
        }}
        onDrop={(event) => {
          if (!files(event)) return
          event.preventDefault()
          setDragging(false)
          void add(imageFiles(event.dataTransfer.files))
        }}
        className={cn(
          'rounded-[14px] border border-input bg-background shadow-float focus-within:ring-[3px] focus-within:ring-ring/40',
          dragging && 'border-primary ring-[3px] ring-ring/40'
        )}
      >
        {attach && images.length > 0 && (
          <ul
            aria-label={t.attached(images.length)}
            className="flex flex-wrap gap-2 px-3 pt-3"
          >
            {images.map((image) => (
              <li
                key={image.id}
                className="relative size-16 overflow-hidden rounded-lg border border-border bg-muted"
              >
                <img
                  src={imageUrl(image)}
                  alt={image.name || t.image}
                  className="size-full object-cover"
                />
                <button
                  type="button"
                  aria-label={t.removeImage(image.name)}
                  onClick={() =>
                    setImages((old) => old.filter((one) => one.id !== image.id))
                  }
                  className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-foreground/70 text-background hover:bg-foreground"
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          aria-label={t.message}
          value={message}
          autoFocus={autoFocus}
          onChange={(event) => setMessage(event.target.value)}
          onCompositionEnd={() => {
            composed.current = Date.now()
          }}
          onPaste={(event) => {
            // An image copied (a screenshot, a file in Finder) goes with it
            const pasted = attach ? imageFiles(event.clipboardData.files) : []
            if (!pasted.length) return
            event.preventDefault()
            void add(pasted)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && stop) {
              event.preventDefault()
              void stop().then(setError)
              return
            }
            // A phone's Return is a new line: its Send button sends
            if (event.key !== 'Enter' || event.shiftKey || phone) return
            // Not while a Korean word is still being put together, nor on
            // the Enter that ends one (Safari tells it after the word)
            if (
              event.nativeEvent.isComposing ||
              event.keyCode === 229 ||
              (safari && Date.now() - composed.current < COMPOSED_MS)
            )
              return
            event.preventDefault()
            send()
          }}
          rows={phone ? 1 : 2}
          placeholder={placeholder}
          className={cn(
            'block w-full resize-none bg-transparent px-4 pt-3 pb-1 text-body leading-relaxed outline-none select-text placeholder:text-muted-foreground [field-sizing:content]',
            phone ? 'max-h-40 min-h-11' : 'max-h-60 min-h-16'
          )}
        />
        <div className="flex min-w-0 items-center gap-2 px-2.5 pb-2.5">
          {attach && (
            <>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={t.attachImage}
                title={t.attachHint}
                disabled={images.length >= IMAGES_MAX}
                onClick={() => picker.current?.click()}
              >
                <ImagePlus />
              </Button>
              <input
                ref={picker}
                type="file"
                accept={IMAGE_TYPES.join(',')}
                multiple
                hidden
                onChange={(event) => {
                  void add(imageFiles(event.target.files))
                  event.target.value = ''
                }}
              />
            </>
          )}
          {tools}
          <span className="flex-1" />
          {gauge}
          {stop && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void stop().then(setError)}
            >
              <Square />
              {t.stop}
            </Button>
          )}
          <Button
            type="submit"
            size="sm"
            disabled={(!message.trim() && !sent.length) || sending}
          >
            <ArrowUp />
            {sendLabel ?? t.send}
          </Button>
        </div>
      </div>
      <InlineError error={error} className="mt-2" />
      {!phone && (
        <p
          className="mt-2 text-meta text-muted-foreground"
          title={mac ? undefined : t.footMore[tool]}
        >
          {foot}
        </p>
      )}
    </form>
  )
}

/** Safari, which ends a word being put together after its Enter */
const safari =
  typeof navigator !== 'undefined' &&
  /AppleWebKit/.test(navigator.userAgent) &&
  !/Chrome|Chromium|Edg/.test(navigator.userAgent)

/**
 * How much of its model's context the conversation takes: Claude Code or
 * Codex summarizes what came before as it fills
 */
function ContextGauge({ live, by }: { live: SessionLive; by: string }) {
  const t = useText(text)
  const phone = usePhone()
  if (!live.context) return null
  const percent = Math.min(
    100,
    Math.round((live.context.used / live.context.window) * 100)
  )
  const model = live.model && !phone ? modelLabel(live.model) : ''
  return (
    <span
      title={t.contextNote(percent, by)}
      aria-label={t.contextNote(percent, by)}
      className={cn(
        'truncate text-meta text-muted-foreground tabular-nums',
        percent >= 80 && 'text-status-interrupted'
      )}
    >
      {t.context(model, percent)}
    </span>
  )
}

/**
 * How it asks before it acts, changed from its next step: Claude Code's
 * modes, or Codex's (Z4), from its next turn
 */
export function ModePicker({
  mode,
  onPick,
  tool = 'claude',
}: {
  mode: string
  onPick: (mode: SessionMode | CodexMode) => Promise<string | undefined>
  tool?: HostTool
}) {
  const t = useText(text)
  const names: Record<string, string> =
    tool === 'codex' ? t.codexModes : t.modes
  const modes = Object.keys(names) as (SessionMode | CodexMode)[]
  const label = names[mode] ?? mode
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          aria-label={`${t.modeLabel}: ${label}`}
          className="text-muted-foreground"
        >
          <ShieldCheck />
          {label}
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" aria-label={t.modeLabel}>
        {modes.map((each) => (
          <DropdownMenuItem key={each} onSelect={() => void onPick(each)}>
            <Check className={cn(each !== mode && 'invisible')} />
            {names[each]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
