import { notLogged } from '@src/sessions/sent'
import type { SessionLive, SessionTalk } from '@src/sessions/types'
import { CLI_NAMES } from '@src/tasks/own-ai'
import { ArrowDown, ChevronRight, ListChecks } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { Button } from '@/components/ui/button'
import { InlineError } from '@/components/ui/inline-error'
import { ScrollArea } from '@/components/ui/scroll-area'
import { SkeletonBlock, SkeletonText } from '@/components/ui/skeleton'
import { homePath } from '@/lib/format'
import { useText } from '@/lib/i18n'
import { usePhone } from '@/lib/phone'
import { parseOtherId } from '@/lib/session-rows'
import { useSessionTalk } from '@/lib/sessions'
import { cn } from '@/lib/utils'
import { sessionSkillsOf } from '@/lib/skill-use'
import { MadeChip, type OpenMade } from './made-card'
import { NowItem, SentItems, TalkItems } from './session-items'
import { StateMark, toolWhere, whereName } from './session-open'
import { text } from './session-page.text'
import { SessionEnd } from './session-wrap'
import { text as listText } from './sessions-page.text'
import { AskCard } from './session-ask'
import { Bar, Elsewhere, SessionButtons, SessionMenu } from './session-bar'
import { SessionSkillLines } from './session-skills'
import { Composer } from './session-composer'
import { PlanBar } from './session-plan'

/** Close enough to the end to follow what comes next */
const FOLLOW_PX = 80
/**
 * How long after your hand moved it a scroll up is yours: a flick goes on
 * after the finger lifts
 */
const HAND_MS = 1500

/** Room between the conversation's end and the composer floating over it */
const DOCK_GAP_PX = 8

/**
 * How long something you sent stays after Claude Code read it, at most, while
 * its log catches up
 */
const SENT_MS = 10_000

const smooth = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth'

/**
 * A session's page (V1): its conversation from its tool's own log as it goes,
 * what it asks, and where you type to it: the composer, for a Claude Code
 * session Pacenote runs or that runs nowhere now (V2); a bar for one open
 * somewhere else, with a copy to continue here (V4); one for Codex's
 */
export function SessionPage({ id }: { id: string }) {
  const t = useText(text)
  const l = useText(listText)
  const phone = usePhone()
  const query = useSessionTalk(id)
  const talk = query.data
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  /** At the end: what comes next scrolls into sight */
  const following = useRef(true)
  /** On the way to the end (Latest): scrolls on the way do not stop it */
  const jumping = useRef(false)
  /** Scrolled up from the end, with more below */
  const [behind, setBehind] = useState(false)
  /** How tall the composer floating over the conversation's end is */
  const [dock, setDock] = useState(0)
  const docked = useCallback((element: HTMLDivElement | null) => {
    if (!element) return
    const measure = () => setDock(element.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  // What Tab or a find moves to scrolls into sight above it, not under it
  useLayoutEffect(() => {
    if (scroller.current)
      scroller.current.style.scrollPaddingBottom = `${dock}px`
  }, [dock])
  const loaded = talk !== undefined
  useEffect(() => {
    const element = scroller.current
    const inner = content.current
    if (!element || !inner) return
    const atEnd = () =>
      element.scrollHeight - element.scrollTop - element.clientHeight <
      FOLLOW_PX
    /** When your hand last moved it: a wheel, a finger, a key, its bar */
    let handAt = 0
    let pressed = false
    const byHand = () => pressed || Date.now() - handAt < HAND_MS
    let lastTop = element.scrollTop
    const onScroll = () => {
      const up = element.scrollTop < lastTop
      lastTop = element.scrollTop
      if (jumping.current && !atEnd()) return
      jumping.current = false
      // Only your hand takes it away from the end. More coming (images
      // loading one after another) or less (the composer's images sent)
      // moves the end, not you: it stays there
      if (following.current && !(up && byHand())) {
        if (!atEnd()) element.scrollTop = element.scrollHeight
        return
      }
      following.current = atEnd()
      setBehind(!following.current)
    }
    // Your hand on it: a jump to the end stops where you take over
    const onHand = () => {
      jumping.current = false
      handAt = Date.now()
    }
    const onPress = () => {
      pressed = true
      onHand()
    }
    const onRelease = () => {
      if (!pressed) return
      pressed = false
      handAt = Date.now()
    }
    // Opening a step or a summary is to read it: what comes next waits below
    const onOpen = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.('[aria-expanded]'))
        following.current = false
    }
    // An answer as it comes, a step opened, the composer grown: kept at the
    // end while following
    const observer = new ResizeObserver(() => {
      if (following.current) element.scrollTop = element.scrollHeight
      else setBehind(!atEnd())
    })
    observer.observe(inner, { box: 'border-box' })
    element.addEventListener('scroll', onScroll, { passive: true })
    element.addEventListener('wheel', onHand, { passive: true })
    element.addEventListener('touchstart', onPress, { passive: true })
    element.addEventListener('pointerdown', onPress)
    element.addEventListener('keydown', onHand)
    window.addEventListener('touchend', onRelease)
    window.addEventListener('pointerup', onRelease)
    inner.addEventListener('click', onOpen)
    return () => {
      observer.disconnect()
      element.removeEventListener('scroll', onScroll)
      element.removeEventListener('wheel', onHand)
      element.removeEventListener('touchstart', onPress)
      element.removeEventListener('pointerdown', onPress)
      element.removeEventListener('keydown', onHand)
      window.removeEventListener('touchend', onRelease)
      window.removeEventListener('pointerup', onRelease)
      inner.removeEventListener('click', onOpen)
    }
  }, [loaded])
  /** To the end, and following from there */
  const toEnd = (animate: boolean) => {
    const element = scroller.current
    following.current = true
    setBehind(false)
    if (!element) return
    jumping.current = animate
    element.scrollTo({
      top: element.scrollHeight,
      behavior: animate ? smooth() : 'auto',
    })
  }
  const live = talk?.live
  const draft = useDraft(live, talk?.items.length ?? 0)
  const sent = useSent(live, talk?.items)
  useLayoutEffect(() => {
    const element = scroller.current
    if (element && following.current) element.scrollTop = element.scrollHeight
  }, [
    talk?.items.length,
    live?.ask?.id,
    live?.step?.text,
    live?.busy,
    live?.doing,
    draft?.length,
    sent.length,
  ])

  // Another of your Macs that stopped answering before its page came
  if (talk === undefined && !query.isError)
    return <TalkSkeleton phone={phone} />
  if (!talk)
    return (
      <div className="mx-auto max-w-4xl px-10 py-9">
        <p className="text-copy text-muted-foreground">
          {parseOtherId(id) ? t.notOnOtherMac : t.notHere}
        </p>
        <Button variant="outline" size="sm" className="mt-4" asChild>
          <a href="#/sessions">{t.backToSessions}</a>
        </Button>
      </div>
    )

  const { row, items } = talk
  const tool = CLI_NAMES[row.tool]
  const openMade = window.pacenoteDesktop?.sessions.openMade
  // Its files open on the Mac it runs on: this one's
  const open: OpenMade | undefined =
    openMade && !talk.mac ? (key, how) => openMade(row.id, key, how) : undefined
  // One open somewhere else works there: said at the end, as it can be
  const workingThere =
    !live?.busy && row.state === 'working' && talk.typeIn !== 'here'
      ? whereName(row, l)
      : undefined
  return (
    <div className="relative h-full">
      <ScrollArea
        viewportRef={scroller}
        className="h-full"
        scrollbarClassName="z-10"
      >
        {/* Its end clears the composer floating over it */}
        <div
          ref={content}
          className="@container mx-auto max-w-4xl px-10 pt-9"
          style={{ paddingBottom: dock + DOCK_GAP_PX }}
        >
          <nav
            data-page-crumbs
            className="flex items-center gap-1.5 text-meta text-muted-foreground"
          >
            <a href="#/sessions" className="hover:text-foreground">
              {l.title}
            </a>
            <ChevronRight aria-hidden="true" className="size-3.5" />
            {/* On another of your Macs: that Mac, then its group there */}
            {talk.mac && (
              <>
                <span>{talk.mac.name}</span>
                <ChevronRight aria-hidden="true" className="size-3.5" />
              </>
            )}
            <span>{talk.group ?? l.notInProject}</span>
          </nav>
          <header className="mt-2 flex items-start gap-3">
            <h1 data-page-title className="min-w-0 flex-1 text-title">
              {row.title}
            </h1>
            {/* On a phone its bar has these (More); another Mac's are
                that Mac's */}
            {!phone && !talk.mac && <SessionEnd talk={talk} />}
            {!phone && !talk.mac && <SessionMenu talk={talk} />}
          </header>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted-foreground">
            {toolWhere(row, l)}
            <StateMark s={row} />
            {row.branch && <span className="font-mono">{row.branch}</span>}
            <span className="max-w-full truncate font-mono">
              {homePath(row.cwd)}
            </span>
            {row.task && (
              <a
                href={`#/tasks/${encodeURIComponent(row.task.id)}`}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-px font-medium hover:text-foreground"
              >
                <ListChecks aria-hidden="true" className="size-3" />
                {row.task.title}
              </a>
            )}
            {!!talk.made?.length && <MadeChip made={talk.made} open={open} />}
          </p>
          <SessionSkillLines skills={sessionSkillsOf(talk)} />
          {items.length > 0 || live?.busy || workingThere || sent.length ? (
            <ol
              aria-label={row.title}
              className="mt-6 flex flex-col gap-3 @max-md:mt-5"
            >
              <TalkItems
                items={items}
                tool={tool}
                engine={row.tool}
                cwd={row.cwd}
                session={row.id}
                made={talk.made}
                open={open}
                compact={phone}
              />
              {/* What started its turn, then the turn, then what waits */}
              <SentItems sent={sent.filter((one) => !one.queued)} tool={tool} />
              <NowItem
                live={live}
                draft={draft}
                tool={tool}
                engine={row.tool}
                cwd={row.cwd}
                where={workingThere}
              />
              <SentItems sent={sent.filter((one) => one.queued)} tool={tool} />
            </ol>
          ) : (
            <p className="mt-6 text-copy text-muted-foreground">
              {talk.error ?? t.nothingSaid}
            </p>
          )}
          {/* Another Mac's is answered there: its state says it asks */}
          {live?.ask && !talk.mac && (
            <AskCard
              id={row.id}
              ask={live.ask}
              cwd={row.cwd}
              by={CLI_NAMES[row.tool]}
            />
          )}
          {live?.error && (
            <InlineError className="mt-4" error={t.stoppedShort(live.error)} />
          )}
        </div>
      </ScrollArea>
      {/*
       * The composer floats over the conversation's end, which scrolls on
       * under it and fades out above it. Only the composer itself takes the
       * pointer: around it, a wheel or a finger scrolls the conversation.
       */}
      <div
        ref={docked}
        className="pointer-events-none absolute inset-x-0 bottom-0"
      >
        {/* Glass over the conversation it scrolls back to */}
        {behind && (
          <Button
            type="button"
            size="icon"
            variant="outline"
            data-state="open"
            aria-label={t.latest}
            title={t.latest}
            onClick={() => toEnd(true)}
            className="motion-fade pointer-events-auto absolute bottom-full left-1/2 size-9 -translate-x-1/2 translate-y-2 rounded-full border-border/70 bg-card/70 shadow-float backdrop-blur-md backdrop-saturate-150 hover:bg-card/90 dark:border-border/70 dark:bg-card/60 dark:hover:bg-card/80"
          >
            <ArrowDown />
            {/* At work: what comes next is on its way */}
            {live?.busy && (
              <span
                aria-hidden="true"
                className="absolute top-0.5 right-0.5 size-2 animate-pulse-dot rounded-full bg-status-running"
              />
            )}
          </Button>
        )}
        <div
          aria-hidden="true"
          className={cn(
            'bg-linear-to-t from-card to-transparent',
            phone ? 'h-4' : 'h-6'
          )}
        />
        <div className="bg-card">
          <div
            className={cn('mx-auto max-w-4xl px-10', phone ? 'pb-3' : 'pb-5')}
          >
            <div className="pointer-events-auto">
              {talk.plan && <PlanBar plan={talk.plan} />}
              {talk.mac ? (
                <Bar
                  title={t.otherMacTitle(talk.mac.name)}
                  lead={t.otherMacLead}
                />
              ) : talk.typeIn === 'here' || talk.typeIn === 'move' ? (
                <Composer talk={talk} onSend={() => toEnd(false)} />
              ) : talk.typeIn === 'elsewhere' ? (
                <Elsewhere talk={talk} />
              ) : (
                <Bar title={t.codexTitle} lead={t.codexLead}>
                  <SessionButtons talk={talk} />
                </Bar>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Who said what, while the Mac reads its log: the page's own frame */
const BUBBLES = [
  { mine: true, lines: ['82%', '46%'] },
  { mine: false, lines: ['94%', '78%', '38%'] },
  { mine: true, lines: ['64%'] },
]

/**
 * The page as it will be, before its log is read: its line of where it
 * runs, a few turns and the box to type in at its foot, so nothing jumps
 * once they come. A phone's bar has its title.
 */
function TalkSkeleton({ phone }: { phone: boolean }) {
  return (
    <div className="motion-skeleton flex h-full flex-col" aria-hidden="true">
      <div className="min-h-0 flex-1 overflow-hidden">
        <div className="mx-auto max-w-4xl px-10 pt-9 pb-6">
          {!phone && (
            <>
              <SkeletonText className="text-meta" width="10rem" />
              <SkeletonText className="mt-2 text-title" width="18rem" />
            </>
          )}
          <SkeletonText
            className={cn('text-meta', !phone && 'mt-1.5')}
            width={phone ? '72%' : '24rem'}
          />
          <ul className={cn('flex flex-col gap-3', phone ? 'mt-5' : 'mt-6')}>
            {BUBBLES.map((bubble, index) => (
              <li key={index} className="flex items-start gap-3">
                <SkeletonBlock className="size-7 shrink-0 rounded-full" />
                <div
                  className={cn(
                    'min-w-0 flex-1 rounded-[20px] px-4 py-3',
                    bubble.mine ? 'bg-well' : 'border border-border'
                  )}
                >
                  <SkeletonText className="text-section" width="7rem" />
                  <div className="mt-1">
                    {bubble.lines.map((width) => (
                      <SkeletonText
                        key={width}
                        className="text-body leading-relaxed"
                        width={width}
                      />
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="shrink-0">
        <div
          className={cn(
            'mx-auto max-w-4xl px-10',
            phone ? 'pt-3 pb-3' : 'pt-4 pb-5'
          )}
        >
          <SkeletonBlock
            className={cn(
              'rounded-[14px]',
              phone ? 'h-[5.5rem]' : 'h-[6.625rem]'
            )}
          />
          {!phone && <SkeletonText className="mt-2 text-meta" width="20rem" />}
        </div>
      </div>
    </div>
  )
}

/**
 * What you sent that its log does not have yet: queued while Claude Code is on
 * a step (sent during its turn), and once read, kept until its log has it, so
 * it does not blink out between the two. Its log may have it before Claude
 * Code tells it back, on a first turn by a second or more: then it is in its
 * log alone, not twice (notLogged).
 */
function useSent(
  live: SessionLive | undefined,
  items: SessionTalk['items'] | undefined
): { text: string; queued: boolean; images?: number }[] {
  const queued = live?.queued
  const since = live?.since
  /** Read, as sent (at), and when it was read here */
  const [read, setRead] = useState<
    { text: string; at: string; seen: number; images?: number }[]
  >([])
  const before = useRef(queued)
  useEffect(() => {
    const gone = (before.current ?? []).filter(
      (one) => !queued?.some((q) => q.at === one.at && q.text === one.text)
    )
    before.current = queued
    if (gone.length)
      setRead((old) => [
        ...old,
        ...gone.map((one) => ({
          text: one.text,
          at: one.at,
          seen: Date.now(),
          ...(one.images ? { images: one.images } : {}),
        })),
      ])
  }, [queued])
  // In its log now, or long enough
  useEffect(() => {
    if (!read.length) return
    const left = notLogged(read, items).filter(
      (one) => Date.now() - one.seen < SENT_MS
    )
    if (left.length !== read.length) {
      setRead(left)
      return
    }
    const timer = setTimeout(
      () => setRead((old) => old.filter((o) => Date.now() - o.seen < SENT_MS)),
      SENT_MS
    )
    return () => clearTimeout(timer)
  }, [read, items])
  const waiting = new Set<object>(
    notLogged([...read, ...(queued ?? [])], items)
  )
  return [
    ...read
      .filter((one) => waiting.has(one))
      .map((one) => ({
        text: one.text,
        queued: false,
        images: one.images,
      })),
    ...(queued ?? [])
      .filter((one) => waiting.has(one))
      .map((one) => ({
        text: one.text,
        images: one.images,
        queued: !!since && Date.parse(one.at) > Date.parse(since),
      })),
  ]
}

/**
 * The answer it writes, as it comes; kept on once written until its log has
 * it, so it does not blink out between the two
 */
function useDraft(
  live: SessionLive | undefined,
  count: number
): string | undefined {
  const [kept, setKept] = useState<{ text: string; count: number }>()
  const draft = live?.draft
  const busy = live?.busy
  useEffect(() => {
    // A new answer begun, or the one written so far
    if (draft !== undefined) setKept(draft ? { text: draft, count } : undefined)
    else
      setKept((old) => (old && (count > old.count || !busy) ? undefined : old))
  }, [draft, count, busy])
  return draft !== undefined ? draft || undefined : kept?.text
}
