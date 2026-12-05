import { Check, Copy, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { useCopy } from '@/lib/clipboard'
import { formatRelative } from '@/lib/format'
import { useLanguage, useText, type LanguagePreference } from '@/lib/i18n'
import { ACCENTS, useTheme, type ThemeMode } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { isLocale, LOCALES, LOCALE_NAMES } from '@src/i18n/locale'
import type { UpdateState } from '@runtime/types'
import { CopyButton } from '../code-block'
import { text } from './settings-page.text'
import { Row } from './settings-fields'
import { CardHeader } from './settings-parts'

/** The General section's own cards: look, language, help and updates */

/**
 * Under Open sessions in, with Desktop app chosen: whether each app is on this
 * Mac, and what opens when it is not
 */
export function AppsHere() {
  const t = useText(text)
  const bridge = window.pacenoteDesktop?.tasks
  const [apps, setApps] = useState<Record<'claude' | 'codex', boolean> | null>()
  useEffect(() => {
    void bridge?.apps().then(setApps)
  }, [bridge])
  if (!apps) return null
  return (
    <ul className="mt-1.5 flex flex-col gap-0.5 text-meta">
      {(['claude', 'codex'] as const).map((tool) => (
        <li key={tool} data-app={tool} className="flex items-center gap-1.5">
          <span
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              apps[tool] ? 'bg-status-succeeded' : 'bg-muted-foreground/40'
            )}
          />
          <span>
            {t.apps[tool]}
            <span className="text-muted-foreground">
              {apps[tool] ? t.appHere : t.appMissing}
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}

export const THEMES: { mode: ThemeMode; icon: LucideIcon }[] = [
  { mode: 'system', icon: Monitor },
  { mode: 'light', icon: Sun },
  { mode: 'dark', icon: Moon },
]

/**
 * System / Light / Dark, as a segmented control like the run list's status
 * filter.
 */
export function ThemePicker() {
  const t = useText(text)
  const { mode, setMode } = useTheme()
  return (
    <Segmented
      label={t.theme}
      value={mode}
      options={THEMES.map(({ mode: value, icon }) => ({
        value,
        label: t.themes[value],
        icon,
      }))}
      onChange={(value) => setMode(value as ThemeMode)}
    />
  )
}

/**
 * The accent: a swatch for each, from green around the color wheel. Each is
 * drawn in its own colors (data-accent gives it that accent's tokens), the
 * chosen one ringed.
 */
export function AccentPicker() {
  const t = useText(text)
  const { accent, setAccent } = useTheme()
  return (
    <div role="radiogroup" aria-label={t.color} className="flex gap-2.5 px-1">
      {ACCENTS.map((value) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={accent === value}
          aria-label={t.accents[value]}
          title={t.accents[value]}
          data-accent={value}
          onClick={() => setAccent(value)}
          className={cn(
            'size-5 rounded-full bg-primary focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none',
            accent === value
              ? 'shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--primary)]'
              : 'shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]'
          )}
        />
      ))}
    </div>
  )
}

/**
 * System / English / 한국어: each language by its own name, in either
 * language. System follows macOS.
 */
export function LanguagePicker() {
  const t = useText(text)
  const { preference, setPreference } = useLanguage()
  return (
    <Segmented
      label={t.language}
      value={preference}
      options={[
        { value: 'system', label: t.languageSystem },
        ...LOCALES.map((locale) => ({
          value: locale,
          label: LOCALE_NAMES[locale],
          lang: locale,
        })),
      ]}
      onChange={(value) => {
        const next: LanguagePreference = isLocale(value) ? value : 'system'
        void setPreference(next)
      }}
    />
  )
}

/**
 * Help: diagnostics to paste into a bug report. The secrets are taken out in
 * the app; the logs can still name channels and people, so it says to read it
 * first.
 */
export function HelpCard() {
  const t = useText(text)
  const diagnostics = window.pacenoteDesktop?.diagnostics
  const { copied, copy: copyText } = useCopy()
  if (!diagnostics) return null
  const copy = () => void copyText(diagnostics().then((text) => text ?? ''))
  return (
    <section className="surface-group">
      <CardHeader title={t.help} />
      <div className="divide-y divide-border">
        <Row
          label={t.diagnostics}
          help={t.diagnosticsHelp}
          warning={copied === 'failed' ? t.copyFailed : undefined}
        >
          <Button size="xs" variant="outline" onClick={copy}>
            {copied === 'yes' ? <Check /> : <Copy />}
            {copied === 'yes' ? t.copied : t.copyDiagnostics}
          </Button>
        </Row>
      </div>
    </section>
  )
}

/** How to update with Homebrew, which installs Pacenote */
const BREW_UPGRADE = 'brew upgrade --cask pacenote'

/**
 * Updates: whether a newer Pacenote is out, and how to get it. The app only
 * tells; Homebrew installs it, quitting the app first and reopening it.
 */
export function UpdatesCard({ update }: { update: UpdateState | undefined }) {
  const t = useText(text)
  const { version } = __PACENOTE_BUILD__
  const latest = update?.latest
  return (
    <section className="surface-group">
      <CardHeader title={t.updates} help={t.updatesHelp} />
      <div className="divide-y divide-border">
        <Row
          label={
            update?.available && latest
              ? t.newVersion(latest.version)
              : `Pacenote ${version}`
          }
          help={
            !update
              ? t.installedOnly
              : update.available
                ? t.howToUpdate(update.current)
                : update.checkedAt
                  ? t.upToDate(formatRelative(update.checkedAt))
                  : t.notChecked
          }
        >
          {update?.available && latest ? (
            <div className="flex items-center gap-1">
              <code className="rounded-md bg-muted px-2 py-1 font-mono text-meta select-text">
                {BREW_UPGRADE}
              </code>
              <CopyButton text={BREW_UPGRADE} />
              {latest.url && (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => window.open(latest.url, '_blank')}
                >
                  {t.releaseNotes}
                </Button>
              )}
            </div>
          ) : null}
        </Row>
      </div>
    </section>
  )
}
