import {
  Box,
  History,
  ListChecks,
  MessagesSquare,
  MonitorSmartphone,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type * as React from 'react'
import { SkeletonBlock, SkeletonText } from '@/components/ui/skeleton'
import { remoteMac } from '@/lib/desktop'
import { useText } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { localized } from '@src/i18n/locale'
import {
  SETTING_SECTIONS,
  settingSections,
  type SettingField,
  type SettingGroupInfo,
  type SettingSection,
} from '@src/settings/fields'
import { text } from './settings-page.text'
import { Advanced } from './settings-fields'

/**
 * The parts every Settings section draws with: the section list, a section's
 * title, a group's card and the chips beside it. A field's row and its
 * controls are settings-fields.tsx, the General section's own cards
 * settings-general.tsx, pairing with a team hub settings-hub.tsx.
 * settings-page.tsx holds the page, its draft and its save bar, and builds
 * each section from these.
 */

/**
 * Settings sections: the bot's own (the settings file), then the desktop app's
 * preferences.
 */
export type Section = SettingSection | 'general' | 'macs'

export const SECTION_ICON: Record<Section, LucideIcon> = {
  messengers: MessagesSquare,
  answers: Sparkles,
  sandbox: Box,
  ops: Wrench,
  tasks: ListChecks,
  logs: History,
  general: SlidersHorizontal,
  macs: MonitorSmartphone,
}

/** A section's name and help, in the app's language */
export function sectionInfo(section: Section): { label: string; help: string } {
  return section === 'general' || section === 'macs'
    ? localized(text).sections[section]
    : settingSections().find((info) => info.id === section)!
}

/**
 * The app's own preferences first, then the bot's settings (as macOS lists
 * General first)
 */
const NAV: { group: 'app' | 'pace'; items: Section[] }[] = [
  { group: 'app', items: ['general', 'macs'] },
  { group: 'pace', items: SETTING_SECTIONS.map((info) => info.id) },
]
/** A short state shown beside a section in the navigation */
export interface Hint {
  tone: 'warn' | 'muted'
  text: string
}
/** The sections, with their changes, issues and states once they are known */
export function SettingsNav({
  section,
  go,
  changes = () => 0,
  issues = () => 0,
  hints = {},
}: {
  section: Section
  go: (section: Section) => void
  changes?: (section: Section) => number
  issues?: (section: Section) => number
  hints?: Partial<Record<Section, Hint>>
}) {
  const t = useText(text)
  // A device of yours lists the sections itself, its own first
  if (remoteMac()) return null
  return (
    <nav
      aria-label={t.navLabel}
      className="flex w-56 shrink-0 flex-col gap-4 border-r border-sidebar-border px-2.5 py-5 @max-[44rem]/settings:w-14 @max-[44rem]/settings:px-2"
    >
      <h1 className="px-2.5 text-heading @max-[44rem]/settings:sr-only">
        {t.title}
      </h1>
      {NAV.map((group) => (
        <div key={group.group} className="space-y-0.5">
          <p className="px-2.5 pb-1 text-caption text-muted-foreground/80 @max-[44rem]/settings:sr-only">
            {t.nav[group.group]}
          </p>
          {group.items.map((id) => (
            <NavItem
              key={id}
              icon={SECTION_ICON[id]}
              label={sectionInfo(id).label}
              active={section === id}
              changes={changes(id)}
              issues={issues(id)}
              hint={hints[id]}
              onClick={() => go(id)}
            />
          ))}
        </div>
      ))}
    </nav>
  )
}

export function SectionTitle({ section }: { section: Section }) {
  const { label, help } = sectionInfo(section)
  // data-section-title: a device of yours draws it as its other settings'
  // titles (the app's index.css)
  return (
    <header data-section-title>
      <h2 className="text-title">{label}</h2>
      <p className="mt-1 text-copy text-muted-foreground">{help}</p>
    </header>
  )
}

/**
 * A section's cards while the settings are read: a card's heading and its
 * rows (a name, a line of help, and the control's place), as tall as theirs
 */
export function SectionSkeleton() {
  return (
    <div className="space-y-8">
      {[3, 2].map((rows, c) => (
        <section key={c} className="surface-group">
          <header className="border-b border-border px-4 py-3">
            <SkeletonText className="text-section" width={c ? '22%' : '30%'} />
            <SkeletonText className="mt-0.5 text-meta" width="58%" />
          </header>
          <div className="divide-y divide-border">
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="flex items-start gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <SkeletonText className="text-row" width={`${38 - i * 6}%`} />
                  <SkeletonText className="mt-0.5 text-meta" width="62%" />
                </div>
                <div className="flex min-h-7 shrink-0 items-center">
                  <SkeletonBlock className="h-7 w-28 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

export function NavItem({
  icon: Icon,
  label,
  active,
  changes,
  issues,
  hint,
  onClick,
}: {
  icon: LucideIcon
  label: string
  active: boolean
  changes: number
  issues: number
  hint?: Hint
  onClick: () => void
}) {
  const t = useText(text)
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      title={label}
      className={cn(
        'flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-copy transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 @max-[44rem]/settings:justify-center @max-[44rem]/settings:px-0',
        active
          ? 'bg-selected font-medium text-foreground'
          : 'text-muted-foreground hover:bg-selected/50 hover:text-foreground'
      )}
    >
      <span className="relative shrink-0">
        <Icon className="size-4" strokeWidth={1.75} />
        {/* With the list as icons, a dot stands in for the issue, change
            count or state text. */}
        {(issues > 0 || changes > 0 || hint?.tone === 'warn') && (
          <span
            className={cn(
              'absolute -top-0.5 -right-0.5 hidden size-1.5 rounded-full @max-[44rem]/settings:block',
              issues > 0
                ? 'bg-status-failed'
                : changes > 0
                  ? 'bg-primary'
                  : 'bg-status-interrupted'
            )}
          />
        )}
      </span>
      <span className="min-w-0 flex-1 truncate @max-[44rem]/settings:sr-only">
        {label}
      </span>
      <span className="contents @max-[44rem]/settings:hidden">
        {issues > 0 ? (
          <span
            className="size-1.5 shrink-0 rounded-full bg-status-failed"
            title={t.issuesToFix(issues)}
          />
        ) : changes > 0 ? (
          <span
            className="shrink-0 rounded-full bg-primary/12 px-1.5 text-caption font-semibold text-primary tabular-nums"
            title={t.unsavedChanges(changes)}
          >
            {changes}
          </span>
        ) : hint ? (
          <span
            className={cn(
              'shrink-0 text-caption',
              hint.tone === 'warn'
                ? 'text-status-interrupted'
                : 'text-muted-foreground/70'
            )}
          >
            {hint.text}
          </span>
        ) : null}
      </span>
    </button>
  )
}

/** A heading, its chip and a line of help: over cards, or in a card's header */
export function SubHeading({
  title,
  help,
  chip,
  className = 'pt-3',
}: {
  title: string
  help?: React.ReactNode
  chip?: React.ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <h3 className="flex items-center gap-2 text-section">
        {title}
        {chip}
      </h3>
      {help && <p className="mt-0.5 text-meta text-muted-foreground">{help}</p>}
    </div>
  )
}

export function CardHeader({
  action,
  ...heading
}: Omit<React.ComponentProps<typeof SubHeading>, 'className'> & {
  action?: React.ReactNode
}) {
  return (
    <header className="flex items-start gap-3 border-b border-border px-4 py-3">
      <SubHeading {...heading} className="min-w-0 flex-1" />
      {action}
    </header>
  )
}

/**
 * One group of settings fields as a card: its basic fields, then the advanced
 * ones folded away.
 */
export function GroupCard({
  info,
  fields,
  row,
  help,
  chip,
  action,
  children,
  after,
}: {
  info: SettingGroupInfo
  fields: SettingField[]
  row: (field: SettingField) => React.ReactNode
  /** Replaces the group's own help text */
  help?: string
  chip?: React.ReactNode
  action?: React.ReactNode
  /** Shown under the header, before the fields */
  children?: React.ReactNode
  /** Shown after the basic fields, before the advanced ones */
  after?: React.ReactNode
}) {
  return (
    <section className="surface-group">
      <CardHeader
        title={info.label}
        help={help ?? info.help}
        chip={chip}
        action={action}
      />
      {children}
      <GroupBody
        fields={fields}
        row={row}
        after={after}
        bordered={Boolean(children)}
      />
    </section>
  )
}

/**
 * A group's fields without a card: its basic fields, then the advanced ones
 * folded away (a card's body, or a connection opened in place)
 */
export function GroupBody({
  fields,
  row,
  after,
  bordered = false,
}: {
  fields: SettingField[]
  row: (field: SettingField) => React.ReactNode
  /** Shown after the basic fields, before the advanced ones */
  after?: React.ReactNode
  /** Something above the fields needs a line under it */
  bordered?: boolean
}) {
  const basic = fields.filter((field) => !field.advanced)
  const advanced = fields.filter((field) => field.advanced)
  return (
    <>
      {basic.length > 0 && (
        <div className="divide-y divide-border">{basic.map(row)}</div>
      )}
      {after}
      {advanced.length > 0 && (
        <Advanced
          count={advanced.length}
          bordered={basic.length > 0 || bordered}
        >
          {advanced.map(row)}
        </Advanced>
      )}
    </>
  )
}

export const CHIP_TONE = {
  ok: 'bg-status-succeeded/12 text-status-succeeded',
  warn: 'bg-status-interrupted/12 text-status-interrupted',
  off: 'bg-muted text-muted-foreground',
}

export function Chip({
  tone,
  title,
  children,
}: {
  tone: keyof typeof CHIP_TONE
  title?: string
  children: React.ReactNode
}) {
  return (
    <span
      title={title}
      className={cn(
        'rounded-sm px-1.5 text-caption leading-4',
        CHIP_TONE[tone]
      )}
    >
      {children}
    </span>
  )
}
