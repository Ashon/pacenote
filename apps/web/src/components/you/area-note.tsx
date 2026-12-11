import { NOTE_CHARS, NOTE_FIELDS, noteLength } from '@src/you/note'
import type { AreaNote, AreaNoteDraft, NoteField } from '@src/you/types'
import { NotebookPen } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { InlineError } from '@/components/ui/inline-error'
import { formatRelative } from '@/lib/format'
import { useText } from '@/lib/i18n'
import { usePaceStart } from '@/lib/pace'
import { cn } from '@/lib/utils'
import { text } from './area-note.text'

/**
 * An area's note, in its open row: where the project stands (goal, in
 * progress, stuck, next) and what is good to know, as you wrote it. A new
 * session on one of its tasks starts with it. Pace keeps it as work in the
 * area wraps up, and says which lines it changed, for you to undo. onSave is
 * missing where notes cannot be kept (a device whose app is older): the note
 * is read only there.
 */
export function AreaNoteCard({
  area,
  note,
  onSave,
  onUndo,
}: {
  area: string
  note: AreaNote | undefined
  onSave?: (note: AreaNoteDraft) => Promise<void>
  /** Takes Pace's last change back */
  onUndo?: () => Promise<void>
}) {
  const t = useText(text)
  const [editing, setEditing] = useState(false)
  const [undoing, setUndoing] = useState(false)
  const [undoError, setUndoError] = useState<string>()
  const pace = note?.pace
  /** Pace on Todo, opened on this project (N6) */
  const talk = usePaceStart()
  const undo = async () => {
    if (!onUndo) return
    setUndoing(true)
    setUndoError(undefined)
    try {
      await onUndo()
    } catch {
      setUndoError(t.notUndone)
    }
    setUndoing(false)
  }
  if (editing && onSave)
    return (
      <NoteForm
        area={area}
        note={note}
        onSave={onSave}
        onDone={() => setEditing(false)}
      />
    )
  if (!note && !onSave) return null
  return (
    <section
      data-area-note
      aria-label={t.noteFor(area)}
      className="flex flex-col gap-1.5 rounded-xl bg-well px-3.5 py-3"
    >
      <div className="flex items-center gap-2">
        <NotebookPen
          aria-hidden="true"
          className="size-3.5 text-muted-foreground"
        />
        <h3 className="text-meta font-medium text-muted-foreground">
          {t.title}
        </h3>
        {note && (
          <span className="text-meta text-muted-foreground">
            ·{' '}
            {pace
              ? t.paceWrote(formatRelative(note.at))
              : t.written(formatRelative(note.at))}
          </span>
        )}
        {talk.can && (
          <Button
            size="xs"
            variant="ghost"
            className="ml-auto"
            disabled={talk.starting}
            onClick={() => void talk.start(t.talkAsk(area), area)}
          >
            {t.talk}
          </Button>
        )}
        {onSave && (
          <Button
            size="xs"
            variant={note ? 'ghost' : 'outline'}
            className={cn(!talk.can && 'ml-auto')}
            onClick={() => setEditing(true)}
          >
            {note ? t.edit : t.write}
          </Button>
        )}
      </div>
      {note ? (
        <dl className="flex flex-col gap-0.5">
          {NOTE_FIELDS.flatMap((field) =>
            note[field]
              ? [
                  <div
                    key={field}
                    className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-3 py-1 text-body"
                  >
                    <dt className="pt-0.5 text-meta text-muted-foreground">
                      {t.fields[field]}
                    </dt>
                    <dd className="whitespace-pre-wrap select-text">
                      {note[field]}
                      {pace?.changed.includes(field) && (
                        <span
                          data-pace-changed
                          className="ml-1.5 text-meta text-muted-foreground"
                        >
                          {t.changed}
                        </span>
                      )}
                    </dd>
                  </div>,
                ]
              : []
          )}
        </dl>
      ) : (
        <p className="text-body text-muted-foreground">{t.empty}</p>
      )}
      {pace && (
        <div
          data-pace-note
          className="flex items-center gap-2 border-t border-border/60 pt-2 text-meta text-muted-foreground"
        >
          <span>
            {t.paceChanged(pace.changed.map((field) => t.fields[field]))}
          </span>
          {onUndo && (
            <Button
              size="xs"
              variant="ghost"
              className="ml-auto"
              disabled={undoing}
              onClick={undo}
            >
              {t.undo}
            </Button>
          )}
        </div>
      )}
      <InlineError error={undoError ?? talk.error} />
    </section>
  )
}

function NoteForm({
  area,
  note,
  onSave,
  onDone,
}: {
  area: string
  note: AreaNote | undefined
  onSave: (note: AreaNoteDraft) => Promise<void>
  onDone: () => void
}) {
  const t = useText(text)
  const id = useId()
  const [draft, setDraft] = useState<AreaNoteDraft>(() =>
    Object.fromEntries(NOTE_FIELDS.map((field) => [field, note?.[field] ?? '']))
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const length = noteLength(draft)
  const over = length > NOTE_CHARS
  const save = async () => {
    setBusy(true)
    setError(undefined)
    try {
      await onSave(draft)
      onDone()
    } catch {
      setError(t.notSaved)
      setBusy(false)
    }
  }
  return (
    <form
      data-area-note="editing"
      aria-label={t.noteFor(area)}
      className="flex flex-col gap-2.5 rounded-xl bg-well px-3.5 py-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (!over && !busy) void save()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDone()
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey))
          event.currentTarget.requestSubmit()
      }}
    >
      <p className="text-meta text-muted-foreground">{t.hint}</p>
      {NOTE_FIELDS.map((field, index) => (
        <NoteInput
          key={field}
          id={`${id}-${field}`}
          field={field}
          value={draft[field] ?? ''}
          autoFocus={index === 0}
          onChange={(value) => setDraft({ ...draft, [field]: value })}
        />
      ))}
      <InlineError error={error} />
      <div className="flex items-center gap-2">
        <span
          className={cn(
            'text-meta tabular-nums',
            over ? 'text-destructive' : 'text-muted-foreground'
          )}
        >
          {over ? t.tooLong(length, NOTE_CHARS) : t.chars(length, NOTE_CHARS)}
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="ml-auto"
          onClick={onDone}
        >
          {t.cancel}
        </Button>
        <Button type="submit" size="sm" disabled={busy || over}>
          {t.save}
        </Button>
      </div>
    </form>
  )
}

function NoteInput({
  id,
  field,
  value,
  autoFocus,
  onChange,
}: {
  id: string
  field: NoteField
  value: string
  autoFocus: boolean
  onChange: (value: string) => void
}) {
  const t = useText(text)
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-meta font-medium">
        {t.fields[field]}
      </label>
      <textarea
        id={id}
        value={value}
        autoFocus={autoFocus}
        rows={field === 'know' ? 4 : 2}
        placeholder={t.placeholders[field]}
        onChange={(event) => onChange(event.target.value)}
        className="w-full resize-y rounded-[10px] border border-input bg-background px-3 py-2 text-body leading-relaxed outline-none select-text focus-visible:ring-[3px] focus-visible:ring-ring/40"
      />
    </div>
  )
}
