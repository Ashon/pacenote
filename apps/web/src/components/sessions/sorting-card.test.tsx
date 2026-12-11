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
import { PlanLine, PlanSteps } from '@/components/tasks/plan-steps'
import { LanguageProvider } from '@/lib/i18n'
import { SortingCard } from './sorting-card'

const task = (id: string, title: string, status = 'open', repo?: string) =>
  ({ id, title, status, repo }) as unknown as TaskView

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

describe('a plan', () => {
  it('shows Pace’s plan as steps and applies it as one line', async () => {
    const plan = vi.fn(async () => ({ id: 'b-9' }))
    window.pacenoteDesktop = {
      language: {},
      tasks: {
        list: async () => ({
          tasks: [
            task('t1', 'Webhook v2', 'open', 'Ashon/payments'),
            task('t2', 'Checkout uses v2', 'open', 'Ashon/checkout-web'),
            task('t3', 'Runbook update', 'open', 'Ashon/runbooks'),
          ],
          bundles: { groups: [] },
        }),
        bundle: vi.fn(),
        plan,
      },
    } as unknown as typeof window.pacenoteDesktop
    const steps = [
      { task: 't1' },
      { task: 't2' },
      { task: 't3', after: ['t1'] },
    ]
    wrap(
      <SortingCard
        sorting={{
          groups: [],
          close: [],
          plan: { title: 'Webhook v2 everywhere', steps },
        }}
      />
    )
    expect(await screen.findByText('Plan · Webhook v2 everywhere')).toBeTruthy()
    expect(screen.getByText('Webhook v2')).toBeTruthy()
    expect(screen.getByText(/Ashon\/checkout-web · after 1/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Apply 1 line' }))
    await waitFor(() =>
      expect(plan).toHaveBeenCalledWith('Webhook v2 everywhere', steps)
    )
  })

  it('shows where each step stands, what Pace says, and the switch', () => {
    window.pacenoteDesktop = {
      language: {},
      sessions: {},
    } as unknown as typeof window.pacenoteDesktop
    const members = [
      {
        ...task('t1', 'Webhook v2', 'done', 'Ashon/payments'),
        wrapUp: { at: 'x', text: 'Live behind a flag' },
      },
      task('t2', 'Checkout uses v2', 'open', 'Ashon/checkout-web'),
      task('t3', 'Runbook update', 'open', 'Ashon/runbooks'),
    ] as TaskView[]
    const group = {
      id: 'b-9',
      tasks: ['t1', 't2', 't3'],
      stale: false,
      canUndo: false,
      tookBack: false,
      at: '2026-12-11T00:00:00Z',
      plan: {
        steps: [
          { task: 't1', after: [] },
          { task: 't2', after: ['t1'] },
          { task: 't3', after: ['t2'] },
        ],
        at: '2026-12-11T00:00:00Z',
      },
    }
    const chain = vi.fn()
    wrap(
      <>
        <PlanLine group={group} members={members} />
        <PlanSteps group={group} members={members} onChain={chain} />
      </>
    )
    expect(screen.getByText('Step 1 is done; step 2 can start.')).toBeTruthy()
    expect(screen.getByText('Live behind a flag')).toBeTruthy()
    expect(screen.getByText('Ashon/runbooks · Waits · after 2')).toBeTruthy()
    const prepare = screen.getByRole('link', { name: /Prepare session/ })
    expect(prepare.getAttribute('href')).toBe('#/sessions/new/t2')
    fireEvent.click(
      screen.getByRole('switch', {
        name: 'Start the next step when I wrap one up',
      })
    )
    expect(chain).toHaveBeenCalledWith(true)
    cleanup()
    // What the latest wrap-up did, for a step not done since
    wrap(
      <PlanLine
        group={{
          ...group,
          plan: {
            ...group.plan,
            last: [
              {
                task: 't2',
                what: 'started',
                session: 'claude:s2',
                at: '2026-12-11T00:00:00Z',
              },
            ],
          },
        }}
        members={members}
      />
    )
    expect(screen.getByText('Step 2 started in its project.')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Open it' }).getAttribute('href')
    ).toContain('claude%3As2')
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
