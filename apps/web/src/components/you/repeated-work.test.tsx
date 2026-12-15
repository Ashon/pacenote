import type { RepeatedWork, RepeatLook } from '@src/skills/types'
import type { RecapView } from '@src/you/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '@/lib/i18n'
import { useWriteRecap } from '@/lib/recap'
import { RepeatedWorkCards } from './repeated-work'

afterEach(() => {
  cleanup()
  delete (window as { pacenoteDesktop?: unknown }).pacenoteDesktop
})

const client = new QueryClient()
const Shell = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>
    <LanguageProvider>{children}</LanguageProvider>
  </QueryClientProvider>
)

const week = (more: Partial<RecapView> = {}): RecapView => ({
  period: 'week',
  key: '2026-12-07',
  start: '2026-12-07T00:00:00.000Z',
  end: '2026-12-14T00:00:00.000Z',
  current: false,
  prev: '2026-11-30',
  totals: { done: 0, commits: 0, days: 0, asks: 0, runs: 0, carried: 0 },
  areas: [],
  emails: [],
  ...more,
})

const look = (more: Partial<RepeatLook>): RepeatLook => ({
  days: 14,
  tasks: 3,
  sessions: 4,
  alone: 2,
  closest: 2,
  needed: 3,
  at: '2026-12-14T09:00:00.000Z',
  ...more,
})

const note = () =>
  document.querySelector('[data-repeat-look]') as HTMLElement | null

describe('RepeatedWorkCards, when nothing is suggested', () => {
  it('says what it looked at, its alone sessions counted in', () => {
    render(<RepeatedWorkCards view={week({ repeatLook: look({}) })} />, {
      wrapper: Shell,
    })
    expect(note()?.textContent).toContain(
      'Looked at 6 sessions (3 tasks) over 14 days'
    )
  })

  it.each([
    ['few', 'Not enough work yet: a suggestion needs 3 alike.'],
    ['unlike', 'None alike enough yet: the closest was 2 of 3.'],
    [
      'skipped',
      'The alike ones you dismissed, made a skill of or marked as other work.',
    ],
  ] as const)('says why in a line: %s', (why, line) => {
    render(<RepeatedWorkCards view={week({ repeatLook: look({ why }) })} />, {
      wrapper: Shell,
    })
    expect(note()?.querySelector(`[data-why="${why}"]`)?.textContent).toBe(line)
  })

  it('says nothing without a look (timed out, or an old kept week)', () => {
    render(<RepeatedWorkCards view={week()} />, { wrapper: Shell })
    expect(note()).toBeNull()
  })
})

const work: RepeatedWork = {
  id: 'repo:release-notes',
  title: 'Write the release notes',
  times: 3,
  days: 14,
  steps: 'pnpm check → git commit',
  tasks: [
    {
      id: 'task-1',
      title: 'Write the release notes for v1.2',
      at: '2026-12-08T10:00:00.000Z',
      different: false,
      sessions: [
        {
          tool: 'claude',
          id: 's-1',
          title: 'Release notes v1.2',
          at: '2026-12-08T10:00:00.000Z',
          different: false,
          steps: [{ label: 'pnpm check', shared: true }],
        },
      ],
    },
    {
      id: 'session:codex:s-2',
      title: 'Write the release notes for v1.3',
      at: '2026-12-09T10:00:00.000Z',
      different: false,
      alone: true,
      sessions: [
        {
          tool: 'codex',
          id: 's-2',
          title: 'Write the release notes for v1.3',
          at: '2026-12-09T10:00:00.000Z',
          minutes: 12,
          different: false,
          steps: [{ label: 'pnpm check', shared: true }],
        },
      ],
    },
  ],
}

describe('RepeatedWorkCards, a session with no task among the evidence', () => {
  it('shows it as its session, linked to the session, not a task', () => {
    const differentWork = vi.fn(async () => ({}))
    ;(window as { pacenoteDesktop?: unknown }).pacenoteDesktop = {
      skills: { differentWork },
      language: {},
    }
    render(<RepeatedWorkCards view={week({ repeated: [work] })} />, {
      wrapper: Shell,
    })
    // Counted as a session, not a task
    fireEvent.click(screen.getByText('Evidence: 1 task, 2 sessions'))
    const row = document.querySelector(
      '[data-evidence-task="session:codex:s-2"]'
    ) as HTMLElement
    expect(row.hasAttribute('data-alone')).toBe(true)
    expect(row.textContent).toContain('Codex session, no task')
    const link = row.querySelector('a') as HTMLAnchorElement
    expect(link.textContent).toBe('Write the release notes for v1.3')
    expect(link.getAttribute('href')).toBe(
      `#/sessions/${encodeURIComponent('codex:s-2')}`
    )
    expect(row.querySelectorAll('a')).toHaveLength(1)
    // Not the same: the task ref it stands for
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Write the release notes for v1.3 is not the same work',
      })
    )
    expect(differentWork).toHaveBeenCalledWith(
      'repo:release-notes',
      { task: 'session:codex:s-2' },
      false
    )
  })
})

describe('useWriteRecap', () => {
  it('shows the view it returns even when the write-up failed', async () => {
    const fresh = week({ repeated: [work] })
    ;(window as { pacenoteDesktop?: unknown }).pacenoteDesktop = {
      language: {},
      recap: {
        write: async () => ({
          view: fresh,
          error: 'Claude Code is at a limit',
        }),
      },
    }
    const { result } = renderHook(() => useWriteRecap(), { wrapper: Shell })
    const error = await result.current(week())
    expect(error).toBe('Claude Code is at a limit')
    expect(client.getQueryData(['recap', 'week', '2026-12-07'])).toBe(fresh)
  })
})
