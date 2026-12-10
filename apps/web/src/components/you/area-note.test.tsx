import type { AreaNote } from '@src/you/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '@/lib/i18n'
import { AreaNoteCard } from './area-note'

const note: AreaNote = {
  goal: 'Refunds within a day',
  know: 'Run pnpm test:pay.',
  at: new Date().toISOString(),
}

const show = (props: Partial<Parameters<typeof AreaNoteCard>[0]>) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LanguageProvider>
        <AreaNoteCard area="Payments" note={undefined} {...props} />
      </LanguageProvider>
    </QueryClientProvider>
  )

afterEach(cleanup)

describe("an area's note", () => {
  it('shows what you wrote, the lines that say something', () => {
    show({ note, onSave: vi.fn() })
    expect(screen.getByText('Refunds within a day')).toBeTruthy()
    expect(screen.getByText('Good to know')).toBeTruthy()
    expect(screen.queryByText('Stuck')).toBeNull()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy()
  })

  it('is written in its row and kept on Save', async () => {
    const onSave = vi.fn(async () => undefined)
    show({ onSave })
    fireEvent.click(screen.getByRole('button', { name: 'Write a note' }))
    fireEvent.change(screen.getByLabelText('Goal'), {
      target: { value: 'Ship refunds' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ goal: 'Ship refunds', stuck: '' })
      )
    )
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    )
  })

  it('is not kept when too long, and says so when it could not be', async () => {
    const onSave = vi.fn(async () => {
      throw new Error('no')
    })
    show({ note, onSave })
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const know = screen.getByLabelText('Good to know')
    fireEvent.change(know, { target: { value: 'x'.repeat(2100) } })
    expect(
      (screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement)
        .disabled
    ).toBe(true)
    fireEvent.change(know, { target: { value: 'Short' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/Could not keep the note/)).toBeTruthy()
  })

  it('is read only where notes cannot be kept, and absent with none', () => {
    const { container } = show({})
    expect(container.querySelector('[data-area-note]')).toBeNull()
    cleanup()
    show({ note })
    expect(screen.getByText('Refunds within a day')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
  })
})
