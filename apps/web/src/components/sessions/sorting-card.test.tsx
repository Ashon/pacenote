import type { TaskView } from '@src/tasks/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PaceBar } from '@/components/tasks/pace-bar'
import { LanguageProvider } from '@/lib/i18n'
import { SortingCard } from './sorting-card'

const task = (id: string, title: string, status = 'open') =>
  ({ id, title, status }) as unknown as TaskView

const wrap = (node: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LanguageProvider>{node}</LanguageProvider>
    </QueryClientProvider>
  )

afterEach(() => {
  cleanup()
  delete (window as { pacenoteDesktop?: unknown }).pacenoteDesktop
})

describe("Pace's suggestion card", () => {
  it('applies the lines you keep, and shows what Todo has already', async () => {
    const bundle = vi.fn(async () => ({ id: 'b-1' }))
    const decide = vi.fn(async () => undefined)
    window.pacenoteDesktop = {
      language: {},
      tasks: {
        list: async () => ({
          tasks: [
            task('t1', 'Retry webhooks'),
            task('t2', 'Checkout error page'),
            task('t3', 'Old runbook', 'done'),
            task('t4', 'Ledger cleanup'),
          ],
          bundles: { groups: [] },
        }),
        bundle,
        decide,
      },
    } as unknown as typeof window.pacenoteDesktop
    wrap(
      <SortingCard
        sorting={{
          groups: [
            { title: 'Refund flow', tasks: ['t1', 't2'], why: 'Same release' },
          ],
          close: [
            { task: 't3', as: 'done' },
            { task: 't4', as: 'dismissed', why: 'Ops owns it' },
          ],
        }}
      />
    )
    expect(await screen.findByText('Group · Refund flow')).toBeTruthy()
    expect(
      screen.getByText('Retry webhooks · Checkout error page')
    ).toBeTruthy()
    // Closed already: applied, nothing to choose
    expect(screen.getByText('Applied')).toBeTruthy()
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Apply: Ledger cleanup' })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Apply 1 line' }))
    await waitFor(() =>
      expect(bundle).toHaveBeenCalledWith(['t1', 't2'], undefined)
    )
    expect(decide).not.toHaveBeenCalled()
  })

  it('closes a task as Pace said', async () => {
    const decide = vi.fn(async () => undefined)
    window.pacenoteDesktop = {
      language: {},
      tasks: {
        list: async () => ({ tasks: [task('t4', 'Ledger cleanup')] }),
        decide,
      },
    } as unknown as typeof window.pacenoteDesktop
    wrap(
      <SortingCard
        sorting={{ groups: [], close: [{ task: 't4', as: 'dismissed' }] }}
      />
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Apply 1 line' }))
    await waitFor(() =>
      expect(decide).toHaveBeenCalledWith('t4', { status: 'dismissed' })
    )
  })
})

describe('Sort out with Pace on Todo', () => {
  it('starts Pace with what you ask and opens its page', async () => {
    const pace = vi.fn(async () => ({ id: 'claude:p1' }))
    window.pacenoteDesktop = {
      language: {},
      sessions: { pace },
    } as unknown as typeof window.pacenoteDesktop
    wrap(<PaceBar tasks={7} projects={3} />)
    expect(
      screen.getByText(
        'Pace reads your 7 open tasks and 3 projects, and suggests. It changes nothing until you apply it.'
      )
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'What can I close?' }))
    await waitFor(() =>
      expect(window.location.hash).toBe('#/sessions/claude%3Ap1')
    )
    expect(pace).toHaveBeenCalledWith('What can I close?', undefined)
  })

  it('is not there without the desktop app', () => {
    wrap(<PaceBar tasks={1} projects={0} />)
    expect(screen.queryByText('Sort out with Pace')).toBeNull()
  })
})
