import type { TakenOut } from '@src/skills/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '@/lib/i18n'
import { LineSources, TakenOutList } from './draft-parts'

afterEach(cleanup)

const client = new QueryClient()
const Shell = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>
    <LanguageProvider>{children}</LanguageProvider>
  </QueryClientProvider>
)
const shown = (children: ReactNode) => render(children, { wrapper: Shell })

const TEXT = [
  '# Release notes',
  '',
  '1. Read what changed with `git log --oneline`.',
  '2. Always open the pull request with `gh pr create`.',
].join('\n')

const row = (line: number) =>
  document.querySelector(`[data-draft-line="${line}"]`) as HTMLElement

describe('LineSources', () => {
  it('names where each line came from, and warns of a line with none', () => {
    shown(
      <LineSources
        text={TEXT}
        lines={[
          { line: 3, from: 'All 3 sessions' },
          { line: 4, from: 'No session behind this line', unsourced: true },
        ]}
      />
    )
    expect(row(3).textContent).toContain('All 3 sessions')
    expect(row(3).dataset.unsourced).toBeUndefined()
    expect(row(4).dataset.unsourced).toBe('true')
    expect(row(4).textContent).toContain('No session behind this line')
  })

  it('marks a line you changed since it was written', () => {
    shown(
      <LineSources
        text={TEXT}
        edited={TEXT.replace('Always open', 'Open')}
        lines={[
          { line: 3, from: 'All 3 sessions' },
          { line: 4, from: 'Dec 9 you said so' },
        ]}
      />
    )
    expect(row(3).dataset.changed).toBeUndefined()
    expect(row(4).dataset.changed).toBe('true')
    expect(row(4).textContent).toContain('You changed this line')
    expect(row(4).textContent).not.toContain('Dec 9 you said so')
  })
})

describe('TakenOutList', () => {
  it('puts a placeholder back on every line it stands on at once', () => {
    const host = (line: number): TakenOut => ({
      kind: 'host',
      text: 'build.acme.internal',
      placeholder: '[host 1]',
      line,
    })
    const items = [host(3), host(5)]
    const putBack = vi.fn()
    const { rerender } = shown(
      <TakenOutList items={items} back={[]} onPutBack={putBack} />
    )
    const buttons = screen.getAllByRole('button', { name: 'Put back' })
    expect(buttons).toHaveLength(2)
    fireEvent.click(buttons[0]!)
    expect(putBack).toHaveBeenCalledWith(items[0], 0)
    rerender(<TakenOutList items={items} back={[0]} onPutBack={putBack} />)
    expect(screen.queryAllByRole('button', { name: 'Put back' })).toHaveLength(
      0
    )
  })
})

describe('LineSources, a Run block', () => {
  const RUN = [
    '## Run',
    '```bash',
    'pnpm check',
    'gh pr create --fill --draft',
    '```',
  ].join('\n')

  it('sets its commands as code, sources and warnings kept', () => {
    shown(
      <LineSources
        text={RUN}
        lines={[
          { line: 3, from: 'All 3 sessions' },
          { line: 4, from: 'No session behind this line', unsourced: true },
        ]}
      />
    )
    expect(row(3).querySelector('[data-code="code"]')?.textContent).toBe(
      'pnpm check'
    )
    expect(row(3).textContent).toContain('All 3 sessions')
    expect(row(4).querySelector('[data-code="code"]')).not.toBeNull()
    expect(row(4).hasAttribute('data-unsourced')).toBe(true)
  })

  it('marks a command you changed, still as code', () => {
    shown(
      <LineSources
        text={RUN}
        lines={[{ line: 4, from: 'S2' }]}
        edited={RUN.replace('--draft', '')}
      />
    )
    expect(row(4).hasAttribute('data-changed')).toBe(true)
    expect(row(4).querySelector('[data-code]')?.className).toContain(
      'line-through'
    )
  })
})
