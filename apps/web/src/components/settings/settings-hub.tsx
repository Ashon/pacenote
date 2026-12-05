import {
  Check,
  CircleCheck,
  Link2,
  LoaderCircle,
  Plug,
  TriangleAlert,
} from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useCopy } from '@/lib/clipboard'
import { useLocale, useText } from '@/lib/i18n'
import { useHubPairing } from '@/lib/hub'
import { cn } from '@/lib/utils'
import { hubShareLink } from '@src/hub/share'
import { HubInstall } from './hub-install'
import { PaceSpinner } from '../pace-spinner'
import { text } from './settings-page.text'

/** Pairing this Mac's Pace with a team hub, and sharing the hub's address */

/**
 * Pairs this desktop with the team hub: get a code, send "@Pace connect
 * <code>" in Slack, then confirm the Slack member who sent it. Confirming is
 * what makes it count, so a code someone else saw and sent first is turned down
 * here.
 */
export function HubPairing({
  hubUrl,
  allow,
  onAddress,
  paired,
  onPaired,
  onDisconnected,
}: {
  hubUrl: string
  /** Who Pace answers now, for a hub installed from here */
  allow: string
  /** A hub installed from here answers at this address */
  onAddress: (url: string) => void
  paired: boolean
  onPaired: (notice: string) => void
  onDisconnected: () => void
}) {
  const t = useText(text)
  const hub = window.pacenoteDesktop?.hub
  const { state, setState, start, cancel, confirm } = useHubPairing({
    pollMs: 2_000,
    expired: t.codeExpired,
    onPaired: (res) => {
      setState({ step: 'idle' })
      onPaired(t.pairedWith(res.user.name, res.team.name, res.started))
    },
  })
  const [busy, setBusy] = useState(false)

  if (!hub) return null
  const disconnect = () => {
    setBusy(true)
    void hub
      .disconnect()
      .then((res) => {
        if ('error' in res) setState({ step: 'error', message: res.error })
        else onDisconnected()
      })
      .finally(() => setBusy(false))
  }

  const body = (() => {
    switch (state.step) {
      case 'idle':
        return paired ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-3">
              <CircleCheck className="size-4 shrink-0 text-status-succeeded" />
              <p className="min-w-0 flex-1 text-copy">{t.hubPaired}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={disconnect}
                disabled={busy}
              >
                {busy && <LoaderCircle className="animate-spin" />}
                {t.disconnect}
              </Button>
            </div>
            <HubShare url={hubUrl} />
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-row">{t.pairTitle}</p>
                <p className="mt-0.5 text-meta text-muted-foreground">
                  {state.note ?? t.pairHelp}
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => start(hubUrl)}
                disabled={!hubUrl}
              >
                <Plug />
                {t.connect}
              </Button>
            </div>
            <HubInstall
              switchHere
              allow={allow}
              url={hubUrl}
              onUp={(url) => {
                onAddress(url)
                start(url)
              }}
              onSwitched={(done) =>
                onPaired(
                  t.pairedWith(done.user.name, done.team.name, done.started)
                )
              }
            />
          </div>
        )
      case 'starting':
        return (
          <p className="flex items-center gap-2 text-copy text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" />
            {t.gettingCode}
          </p>
        )
      case 'waiting':
        return (
          <div className="space-y-2.5">
            <p className="text-copy">{t.mentionWithCode}</p>
            <div className="flex items-center gap-3">
              <code className="rounded-lg bg-card px-3 py-2 font-mono text-heading tracking-wide shadow-xs select-all">
                @Pace connect {state.code}
              </code>
              <Button size="sm" variant="ghost" onClick={() => cancel()}>
                {t.cancel}
              </Button>
            </div>
            {/* Pace itself is watching Slack for the mention. */}
            <p className="flex items-center gap-2 text-meta text-muted-foreground">
              <PaceSpinner className="size-6" />
              <span>
                {t.waitingCode((words) => (
                  <span className="text-shimmer">{words}</span>
                ))}
              </span>
            </p>
          </div>
        )
      case 'bound':
      case 'confirming':
        return (
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1 text-copy">
              {t.sentCode(
                <>
                  <b>{state.user.name}</b>{' '}
                  <span className="font-mono text-meta text-muted-foreground">
                    ({state.user.id})
                  </span>
                </>
              )}
            </p>
            <Button
              size="sm"
              variant="ghost"
              disabled={state.step === 'confirming'}
              onClick={() => cancel(t.pairCancelled)}
            >
              {t.no}
            </Button>
            <Button
              size="sm"
              disabled={state.step === 'confirming'}
              onClick={() => confirm(state.user)}
            >
              {state.step === 'confirming' && (
                <LoaderCircle className="animate-spin" />
              )}
              {t.yesPair}
            </Button>
          </div>
        )
      case 'error':
        return (
          <div className="flex items-center gap-3">
            <TriangleAlert className="size-4 shrink-0 text-status-failed" />
            <p className="min-w-0 flex-1 text-copy text-status-failed">
              {state.message}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setState({ step: 'idle' })}
            >
              {t.tryAgain}
            </Button>
          </div>
        )
    }
  })()
  return (
    <div className="border-t border-border bg-well/60 px-4 py-3">{body}</div>
  )
}

/**
 * A link for teammates to pair with the same hub, each with their own Slack
 * account: pacenote.dev's join page, which opens Pacenote on it or says how to
 * install Pacenote first (hubShareLink)
 */
function HubShare({ url }: { url: string }) {
  const t = useText(text)
  const locale = useLocale()
  const { copied, copy: copyText } = useCopy(1_500)
  const copy = () => void copyText(hubShareLink(url, locale))
  return (
    <div className="flex items-center gap-3" data-hub-share>
      <div className="min-w-0 flex-1">
        <p className="text-row">{t.shareHub}</p>
        <p
          className={cn(
            'mt-0.5 text-meta',
            copied === 'failed' ? 'text-status-failed' : 'text-muted-foreground'
          )}
        >
          {copied === 'failed' ? t.shareHubFailed : t.shareHubHelp}
        </p>
      </div>
      <Button size="sm" variant="outline" onClick={copy} disabled={!url}>
        {copied === 'yes' ? <Check /> : <Link2 />}
        {copied === 'yes' ? t.copied : t.copyShareLink}
      </Button>
    </div>
  )
}
