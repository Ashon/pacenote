import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { LanguageProvider } from '@/lib/i18n'
import { RunGuide } from './skills-page'

type Desktop = { pacenoteDesktop?: unknown }

afterEach(() => {
  cleanup()
  delete (window as Desktop).pacenoteDesktop
})

const shown = (locale: 'en' | 'ko', children: ReactNode) => {
  ;(window as Desktop).pacenoteDesktop = {
    language: { initial: { preference: locale, locale } },
  }
  return render(children, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={new QueryClient()}>
        <LanguageProvider>{children}</LanguageProvider>
      </QueryClientProvider>
    ),
  })
}

describe('RunGuide', () => {
  it('says the Run and Checks shape and links the guide', () => {
    shown('en', <RunGuide />)
    const guide = screen.getByRole('region', {
      name: 'Make it run the same way each time',
    })
    expect(
      [...guide.querySelectorAll('code')].map((code) => code.textContent)
    ).toEqual(['## Run', '$VERSION', '## Checks'])
    const link = screen.getByRole('link', { name: 'How to write a skill' })
    expect(link.getAttribute('href')).toBe('https://pacenote.dev/guide/skills/')
    expect(link.getAttribute('target')).toBe('_blank')
  })

  it('links the Korean guide in Korean', () => {
    shown('ko', <RunGuide />)
    expect(
      screen.getByRole('link', { name: '스킬 쓰는 법' }).getAttribute('href')
    ).toBe('https://pacenote.dev/ko/guide/skills/')
  })
})
