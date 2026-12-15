import type { SkillAfter, SkillLook, SkillTune } from '@src/skills/types'
import type { RecapView } from '@src/you/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '@/lib/i18n'
import { useRecap } from '@/lib/recap'
import { SkillReviewCards, TuneSheet } from './skill-review'

type Desktop = { pacenoteDesktop?: unknown }

afterEach(() => {
  cleanup()
  delete (window as Desktop).pacenoteDesktop
})

/** A fake desktop bridge: the language, the recap and skills given */
const desktop = (more: { recap?: object; skills?: object }) => {
  ;(window as Desktop).pacenoteDesktop = {
    language: {},
    ai: { now: async () => undefined },
    ...more,
  }
}

const shown = (children: ReactNode) => {
  const client = new QueryClient()
  return render(children, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <LanguageProvider>{children}</LanguageProvider>
      </QueryClientProvider>
    ),
  })
}

const WAS = [
  '---',
  'name: release-notes',
  '---',
  '1. List the commits.',
  '2. Run pnpm check.',
].join('\n')

const tune = (more: Partial<SkillTune> = {}): SkillTune => ({
  skill: 'release-notes',
  from: 1,
  was: WAS,
  text: `${WAS}\n3. Open the pull request.`,
  by: 'claude',
  lines: [{ line: 6, from: 'All 3 sessions' }],
  takenOut: [],
  why: 'Every session opened a pull request',
  at: '2026-12-14T09:00:00.000Z',
  ...more,
})

const saveButton = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: 'Save as v2' })

describe('TuneSheet', () => {
  it('saves a change every line of which a session is behind', async () => {
    desktop({ skills: { tune: async () => tune() } })
    shown(<TuneSheet skill="release-notes" onClose={() => {}} />)
    await waitFor(() => expect(saveButton().disabled).toBe(false))
    expect(document.querySelector('[data-save-blocked]')).toBeNull()
  })

  it('has nothing to save when the text is the version you have', async () => {
    desktop({ skills: { tune: async () => tune({ text: WAS, lines: [] }) } })
    shown(<TuneSheet skill="release-notes" onClose={() => {}} />)
    await screen.findByText('No change from the version you have.')
    expect(saveButton().disabled).toBe(true)
  })

  it('will not save a line no session is behind, and says why, until it is edited away', async () => {
    desktop({
      skills: {
        tune: async () =>
          tune({
            text: `${WAS}\n3. Always open the pull request as a draft.`,
            lines: [
              { line: 6, from: 'No session behind this line', unsourced: true },
            ],
          }),
      },
    })
    shown(<TuneSheet skill="release-notes" onClose={() => {}} />)
    await waitFor(() => expect(saveButton().disabled).toBe(true))
    const hint = document.querySelector('[data-save-blocked]')
    expect(hint?.textContent).toBe(
      'Edit or remove the lines no session is behind to save.'
    )
    expect(saveButton().getAttribute('aria-describedby')).toBe(hint?.id)
    // The line is marked where it is in the change
    const marked = document.querySelectorAll('[data-diff][data-unsourced]')
    expect([...marked].map((line) => line.textContent)).toEqual([
      '+3. Always open the pull request as a draft.',
    ])
    // Edited by hand: no longer the line no session was behind
    fireEvent.click(screen.getByRole('radio', { name: 'SKILL.md' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'SKILL.md' }), {
      target: { value: `${WAS}\n3. Open the pull request.` },
    })
    expect(saveButton().disabled).toBe(false)
    expect(document.querySelector('[data-save-blocked]')).toBeNull()
  })

  it('sets the Run block as code in the change, its fences quiet', async () => {
    const run = (cmd: string) =>
      `${WAS}\n## Run\n\`\`\`bash\npnpm check\n${cmd}\n\`\`\``
    desktop({
      skills: {
        tune: async () =>
          tune({
            was: run('gh pr create'),
            text: run('gh pr create --fill'),
            lines: [{ line: 9, from: 'All 3 sessions' }],
          }),
      },
    })
    shown(<TuneSheet skill="release-notes" onClose={() => {}} />)
    await waitFor(() => expect(saveButton().disabled).toBe(false))
    const line = (kind: string) =>
      document.querySelector(`[data-diff="${kind}"] [data-code]`)
    expect(line('out')?.getAttribute('data-code')).toBe('code')
    expect(line('out')?.textContent).toBe('gh pr create')
    expect(line('in')?.textContent).toBe('gh pr create --fill')
    expect(
      [
        ...document.querySelectorAll('[data-diff="same"] [data-code="fence"]'),
      ].map((fence) => fence.textContent)
    ).toEqual(['```bash', '```'])
  })

  it('shows why saving failed', async () => {
    const saveTune = vi.fn(async () => ({
      error: 'release-notes changed since: write it again',
    }))
    desktop({ skills: { tune: async () => tune(), saveTune } })
    shown(<TuneSheet skill="release-notes" onClose={() => {}} />)
    await waitFor(() => expect(saveButton().disabled).toBe(false))
    fireEvent.click(saveButton())
    await screen.findByText('release-notes changed since: write it again')
    expect(saveTune).toHaveBeenCalledWith('release-notes', {
      from: 1,
      text: tune().text,
    })
    expect(document.querySelector('[data-tuned]')).toBeNull()
  })
})

const week = (more: Partial<RecapView> = {}): RecapView => ({
  period: 'week',
  key: '2026-12-07',
  start: '2026-12-07T00:00:00.000Z',
  end: '2026-12-14T00:00:00.000Z',
  current: true,
  prev: '2026-11-30',
  totals: { done: 0, commits: 0, days: 0, asks: 0, runs: 0, carried: 0 },
  areas: [],
  emails: [],
  ...more,
})

const after = (more: Partial<SkillAfter> = {}): SkillAfter => ({
  id: '2026-12-07:release-notes:2',
  skill: 'release-notes',
  from: 1,
  to: 2,
  since: '2026-11-30T09:00:00.000Z',
  change: 'Opens the pull request',
  rows: [
    { kind: 'fit', before: '4', after: '5', better: true },
    { kind: 'steps', before: '90%', after: '60%', better: false },
    { kind: 'helped', before: '3 of 4', after: '1 of 5', better: false },
  ],
  worse: false,
  enough: true,
  source: 'From 9 sessions and what you said at 7 wrap-ups',
  ...more,
})

/** The week's cards as the recap page shows them, read from the bridge */
function Week() {
  const recap = useRecap('week')
  return recap.data ? <SkillReviewCards view={recap.data} /> : null
}

/** A recap whose view the bridge's calls change, as the desktop app does */
const recapOf = (first: RecapView) => {
  let view = first
  return {
    recap: { get: async () => view },
    /** Answers with the view changed, from now on */
    then: (next: Partial<RecapView>) => async () => {
      view = { ...view, ...next }
      return view
    },
  }
}

const card = () =>
  document.querySelector('[data-skill-after]') as HTMLElement | null

describe('AfterCard', () => {
  it('puts going back first when the version did worse, the worse rows marked', async () => {
    desktop(recapOf(week({ skillAfter: [after({ worse: true })] })))
    shown(<Week />)
    await waitFor(() => expect(card()).not.toBeNull())
    expect(card()?.hasAttribute('data-worse')).toBe(true)
    expect(card()?.textContent).toContain('v2 did worse. Go back?')
    expect(screen.getAllByLabelText('Worse')).toHaveLength(2)
    expect(screen.getAllByLabelText('Better')).toHaveLength(1)
    const buttons = card()!.querySelectorAll('button')
    expect(buttons[0]?.textContent).toBe('Back to v1')
    expect(buttons[1]?.textContent).toBe('Keep v2')
  })

  it('offers keeping first otherwise, and goes once kept', async () => {
    const fake = recapOf(week({ skillAfter: [after()] }))
    const keepTune = vi.fn(fake.then({ skillAfter: [] }))
    desktop({ recap: fake.recap, skills: { keepTune } })
    shown(<Week />)
    await waitFor(() => expect(card()).not.toBeNull())
    expect(card()?.hasAttribute('data-worse')).toBe(false)
    expect(card()?.textContent).not.toContain('did worse')
    expect(card()!.querySelector('button')?.textContent).toBe('Keep v2')
    fireEvent.click(screen.getByRole('button', { name: 'Keep v2' }))
    await waitFor(() => expect(card()).toBeNull())
    expect(keepTune).toHaveBeenCalledWith('2026-12-07:release-notes:2')
  })

  it('takes the version before back, and goes with the version it was about', async () => {
    const fake = recapOf(week({ skillAfter: [after({ worse: true })] }))
    const revert = vi.fn(async () => {
      await fake.then({ skillAfter: [] })()
      return { skill: {}, text: WAS }
    })
    desktop({ recap: fake.recap, skills: { revert } })
    shown(<Week />)
    await waitFor(() => expect(card()).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Back to v1' }))
    await waitFor(() => expect(card()).toBeNull())
    expect(revert).toHaveBeenCalledWith('release-notes', 1)
  })

  it('says only where it would come from when there is not enough to compare', async () => {
    desktop(
      recapOf(
        week({
          skillAfter: [
            after({ enough: false, rows: [], source: 'Not enough yet' }),
          ],
        })
      )
    )
    shown(<Week />)
    await waitFor(() => expect(card()).not.toBeNull())
    expect(card()?.textContent).toContain('Not enough yet')
    expect(card()?.querySelector('table')).toBeNull()
  })
})

const look: SkillLook = {
  id: '2026-12-07:release-notes:skipped',
  skill: 'release-notes',
  version: 1,
  kind: 'skipped',
  line: 'Sessions skip step 2',
  evidence: [],
  offer: 'tune',
}

describe('A skill to look at', () => {
  it('tunes it for the week whose card asked', async () => {
    const tuneOf = vi.fn(async () => tune())
    desktop({
      recap: recapOf(week({ skillLooks: [look] })).recap,
      skills: { tune: tuneOf },
    })
    shown(<Week />)
    fireEvent.click(await screen.findByRole('button', { name: 'Tune it' }))
    await screen.findByRole('dialog', { name: 'Tune release-notes' })
    expect(tuneOf).toHaveBeenCalledWith(
      'release-notes',
      undefined,
      '2026-12-07'
    )
  })

  it('goes on Not now', async () => {
    const fake = recapOf(week({ skillLooks: [look] }))
    const notNow = vi.fn(fake.then({ skillLooks: [] }))
    desktop({ recap: fake.recap, skills: { notNow } })
    shown(<Week />)
    const at = () => document.querySelector('[data-skill-look]')
    await waitFor(() => expect(at()).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(at()).toBeNull())
    expect(notNow).toHaveBeenCalledWith(look.id)
  })
})
