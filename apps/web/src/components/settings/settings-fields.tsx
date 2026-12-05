import {
  ChevronRight,
  CircleCheck,
  CircleX,
  FolderOpen,
  TriangleAlert,
} from 'lucide-react'
import { useId, useState } from 'react'
import type * as React from 'react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { FieldLabel, Switch } from '@/components/ui/switch'
import { remoteMac } from '@/lib/desktop'
import { useText } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { MAC_ONLY_SETTINGS } from '@src/macs/asks'
import type { SlackCheckItem } from '@src/messengers/slack/check'
import { type SettingField, type SettingsView } from '@src/settings/fields'
import { text } from './settings-page.text'

/**
 * A setting's row in Settings and the control it is changed with
 * (src/settings/fields.ts says which), with the notes a row may carry
 */

export function PathControl({
  path,
  label,
  onOpen,
}: {
  path: string
  label: string
  onOpen: () => void
}) {
  return (
    <div className="flex items-center gap-1.5">
      {/* A long path is cut short here; hover shows it whole. */}
      <span
        title={path}
        className="max-w-64 truncate font-mono text-meta text-muted-foreground select-text"
      >
        {path}
      </span>
      <Button variant="ghost" size="xs" onClick={onOpen}>
        <FolderOpen />
        {label}
      </Button>
    </div>
  )
}

/** What a choice shows besides its options (see choiceExtras) */
export interface ChoiceExtras {
  /** Under an option, by its value */
  footers?: Partial<Record<string, React.ReactNode>>
  /** Under the options */
  below?: React.ReactNode
}

/** What a field's control shows and edits */
export interface ControlProps {
  field: SettingField
  view: SettingsView
  value: string
  editing: boolean
  onChange: (value: string) => void
  onEdit: (on: boolean) => void
  /** Saves just this secret (Enter); Escape cancels */
  onSave: () => void
  saving: boolean
}

export function FieldRow({
  extras,
  changed,
  issue,
  ...control
}: ControlProps & { extras?: ChoiceExtras; changed: boolean; issue?: string }) {
  const t = useText(text)
  const { field, value, onChange } = control
  const mac = remoteMac()
  if (mac && MAC_ONLY_SETTINGS.has(field.key))
    return (
      <Row label={field.label} setting={field.key} help={field.help}>
        <OnTheMac field={field} view={control.view} mac={mac} />
      </Row>
    )
  const overridden = control.view.overridden.includes(field.key)
  const label = (
    <span className="flex items-center gap-1.5">
      {field.label}
      {changed && (
        <span
          className="size-1.5 rounded-full bg-primary"
          aria-label={t.changed}
        />
      )}
    </span>
  )
  const warning = overridden ? t.overridden : undefined
  // Options that explain themselves are laid out as cards; the card's title
  // names the choice.
  if (field.type === 'select' && field.options?.some((option) => option.help)) {
    return (
      <div data-setting={field.key} className="px-4 py-3">
        <Choice
          field={field}
          value={value}
          onChange={onChange}
          footers={extras?.footers}
        />
        <RowNotes warning={warning} issue={issue} />
        {extras?.below}
      </div>
    )
  }
  return (
    <Row
      label={label}
      setting={field.key}
      help={field.help}
      issue={issue}
      warning={warning}
      below={extras?.below}
    >
      <Control {...control} />
    </Row>
  )
}

/** On a device of yours, in place of what only happens at the Mac */
export function OnTheMacNote({ mac }: { mac: string }) {
  const t = useText(text)
  return (
    <p className="border-t border-border px-4 py-3 text-meta text-muted-foreground">
      {t.onTheMac(mac)}
    </p>
  )
}

/**
 * A setting a device of yours leaves to the Mac (MAC_ONLY_SETTINGS): what it
 * is there, and where to change it. A secret, only whether it is set.
 */
function OnTheMac({
  field,
  view,
  mac,
}: {
  field: SettingField
  view: SettingsView
  mac: string
}) {
  const t = useText(text)
  const value = view.values[field.key] ?? ''
  const shown =
    field.type === 'secret'
      ? view.secrets[field.key]?.set
        ? t.setOn(mac)
        : t.notSet
      : (field.options?.find((option) => option.value === value)?.label ??
        value)
  return (
    <div className="flex max-w-72 flex-col items-end gap-0.5 text-right @max-[36rem]/content:items-start @max-[36rem]/content:text-left">
      <span
        className={cn(
          'text-meta break-all',
          field.type === 'text' && value && !field.options && 'font-mono',
          !value && field.type !== 'secret' && 'text-muted-foreground'
        )}
      >
        {shown || t.notSet}
      </span>
      {field.type !== 'secret' && (
        <span className="text-caption text-muted-foreground">
          {t.changeOn(mac)}
        </span>
      )}
    </div>
  )
}

export function Choice({
  field,
  value,
  onChange,
  footers,
}: {
  field: SettingField
  value: string
  onChange: (value: string) => void
  /** Under an option, outside its radio: a state and the action it needs */
  footers?: Partial<Record<string, React.ReactNode>>
}) {
  const selected = value || field.default || ''
  return (
    <div
      role="radiogroup"
      aria-label={field.label}
      className={cn(
        'grid gap-2',
        (field.options?.length ?? 0) > 2
          ? 'grid-cols-3 @max-[52rem]/content:grid-cols-1'
          : 'grid-cols-2 @max-[36rem]/content:grid-cols-1'
      )}
    >
      {field.options?.map((option) => {
        const checked = option.value === selected
        const footer = footers?.[option.value]
        return (
          <div
            key={option.value}
            data-choice={option.value}
            className={cn(
              'flex flex-col rounded-xl border transition-colors',
              checked
                ? 'border-primary/50 bg-primary/6'
                : 'border-border hover:border-primary/30'
            )}
          >
            <button
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => onChange(option.value)}
              className="flex flex-1 flex-col justify-start rounded-xl px-3 py-2.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
            >
              <span className="flex items-center gap-2 text-row">
                <span
                  className={cn(
                    'grid size-3.5 shrink-0 place-items-center rounded-full border',
                    checked ? 'border-primary' : 'border-muted-foreground/40'
                  )}
                >
                  {checked && (
                    <span className="size-1.5 rounded-full bg-primary" />
                  )}
                </span>
                {option.label}
              </span>
              {option.help && (
                <span className="mt-1 block text-meta text-muted-foreground">
                  {option.help}
                </span>
              )}
            </button>
            {footer && (
              <div
                className={cn(
                  'flex min-h-10 flex-wrap items-center gap-x-2 gap-y-1.5 border-t px-3 py-2 text-meta',
                  checked ? 'border-primary/20' : 'border-border'
                )}
              >
                {footer}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function Control({
  field,
  view,
  value,
  editing,
  onChange,
  onEdit,
  onSave,
  saving,
}: ControlProps) {
  const t = useText(text)
  switch (field.type) {
    case 'secret': {
      const secret = view.secrets[field.key]
      if (!editing) {
        return (
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'text-meta',
                // The key's last characters are code; "Not set" is words.
                secret?.set
                  ? 'font-mono text-foreground'
                  : 'text-muted-foreground'
              )}
            >
              {secret?.set ? secret.hint : t.notSet}
            </span>
            <Button size="xs" variant="outline" onClick={() => onEdit(true)}>
              {secret?.set ? t.change : t.enter}
            </Button>
          </div>
        )
      }
      return (
        <div className="flex w-80 max-w-full items-center gap-1.5">
          <Input
            type="password"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={value}
            placeholder={field.placeholder}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && value.trim() && !saving) {
                e.preventDefault()
                onSave()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                onEdit(false)
              }
            }}
            className="h-7 font-mono text-meta"
          />
          <Button size="xs" onClick={onSave} disabled={!value.trim() || saving}>
            {t.save}
          </Button>
          <Button size="xs" variant="ghost" onClick={() => onEdit(false)}>
            {t.cancel}
          </Button>
        </div>
      )
    }
    case 'toggle':
      return (
        <Switch
          checked={(value || field.default) === 'on'}
          onChange={(on) => onChange(on ? 'on' : 'off')}
        />
      )
    case 'select':
      if (field.segmented)
        return (
          <Segmented
            label={field.label}
            value={value || field.default || ''}
            options={field.options ?? []}
            onChange={onChange}
          />
        )
      return (
        <select
          value={value || field.default || ''}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 rounded-md border border-input bg-background px-2 text-meta outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 dark:bg-input/30"
        >
          {field.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )
    default:
      return (
        <Input
          value={value}
          inputMode={field.type === 'number' ? 'numeric' : undefined}
          placeholder={
            field.placeholder ??
            (field.default ? t.defaultValue(field.default) : t.notSet)
          }
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            'h-7 text-meta',
            field.type === 'number'
              ? 'w-32 text-right tabular-nums'
              : 'w-72 max-w-full'
          )}
        />
      )
  }
}

export function Row({
  label,
  setting,
  help,
  issue,
  warning,
  below,
  children,
}: {
  label: React.ReactNode
  /** The setting the row edits, for finding it (never shown) */
  setting?: string
  help?: string
  issue?: string
  warning?: string
  /** Under its help: a state the setting depends on */
  below?: React.ReactNode
  children: React.ReactNode
}) {
  const labelId = useId()
  return (
    <div
      data-setting={setting}
      className="flex items-start gap-4 px-4 py-3 @max-[36rem]/content:flex-col @max-[36rem]/content:gap-2"
    >
      <div className="min-w-0 flex-1 @max-[36rem]/content:w-full">
        <div id={labelId} className="text-row">
          {label}
        </div>
        {help && (
          <p className="mt-0.5 text-meta text-muted-foreground">{help}</p>
        )}
        <RowNotes warning={warning} issue={issue} />
        {below}
      </div>
      <div className="flex min-h-7 max-w-full shrink-0 items-center">
        {/* A switch or a choice here is named by the row's label */}
        <FieldLabel.Provider value={labelId}>{children}</FieldLabel.Provider>
      </div>
    </div>
  )
}

function RowNotes({ warning, issue }: { warning?: string; issue?: string }) {
  return (
    <>
      {warning && (
        <p className="mt-1 flex items-center gap-1 text-meta text-status-interrupted">
          <TriangleAlert className="size-3.5 shrink-0" />
          <span className="select-text">{warning}</span>
        </p>
      )}
      {issue && (
        <p className="mt-1 text-meta text-status-failed select-text">{issue}</p>
      )}
    </>
  )
}

export function Advanced({
  count,
  bordered,
  children,
}: {
  count: number
  /** Separates the toggle from rows above it */
  bordered: boolean
  children: React.ReactNode
}) {
  const t = useText(text)
  const [open, setOpen] = useState(false)
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={cn(bordered && 'border-t border-border')}
    >
      <CollapsibleTrigger className="flex w-full items-center gap-1 px-4 py-2 text-left text-meta text-muted-foreground hover:text-foreground">
        <ChevronRight
          className={cn('size-3.5 transition-transform', open && 'rotate-90')}
        />
        {t.advanced(count)}
      </CollapsibleTrigger>
      <CollapsibleContent className="divide-y divide-border border-t border-border">
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}

export function CheckResult({ items }: { items: SlackCheckItem[] }) {
  return (
    <ul className="space-y-1 border-b border-border bg-well/60 px-4 py-2.5">
      {items.map((item) => (
        <li key={item.label} className="flex items-start gap-2 text-meta">
          {item.ok ? (
            <CircleCheck className="mt-px size-3.5 shrink-0 text-status-succeeded" />
          ) : (
            <CircleX className="mt-px size-3.5 shrink-0 text-status-failed" />
          )}
          <span className="w-20 shrink-0 font-medium">{item.label}</span>
          <span className="text-muted-foreground select-text">
            {item.detail}
          </span>
        </li>
      ))}
    </ul>
  )
}
