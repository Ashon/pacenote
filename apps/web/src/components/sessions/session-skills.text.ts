import type { Locale } from '@src/i18n/locale'

const en = {
  skill: 'Skill',
  skillsLabel: 'Skills in this session',
  followed: (n: number, of: number) => `Followed ${n} of ${of} steps`,
  skipped: (step: number, label: string) => `Skipped step ${step} · ${label}`,
  added: (n: number, first: string) =>
    n === 1 ? `1 step added: ${first}` : `${n} steps added: ${first}, …`,
  offeredNotUsed: 'Offered, not used',
  notInvoked: 'Not used yet',
  didItHelp: (name: string, version?: number) =>
    version ? `Did ${name} v${version} help?` : `Did ${name} help?`,
  helped: 'Helped',
  notReally: 'Not really',
  missing: 'What was missing? (optional)',
  missingFor: (name: string) => `What was missing from ${name}`,
  differently: 'What this session did differently',
  youAdded: 'You added:',
  forNextTime: 'a step for next time',
  skippedStep: (step: number, label: string) =>
    `Skipped step ${step}, ${label}`,
  justThisTime: 'just this time, unless you keep it',
  feedbackHint: 'Kept for its next version, not changed now.',
}

const ko: typeof en = {
  skill: '스킬',
  skillsLabel: '이 세션의 스킬',
  followed: (n, of) => `${of}단계 중 ${n}단계 따름`,
  skipped: (step, label) => `${step}단계 건너뜀 · ${label}`,
  added: (n, first) =>
    n === 1 ? `1단계 더함: ${first}` : `${n}단계 더함: ${first}, …`,
  offeredNotUsed: '권했지만 안 씀',
  notInvoked: '아직 안 씀',
  didItHelp: (name, version) =>
    version ? `${name} v${version}, 도움이 됐나요?` : `${name}, 도움이 됐나요?`,
  helped: '도움 됐어요',
  notReally: '별로요',
  missing: '빠진 게 있었나요? (선택)',
  missingFor: (name) => `${name}에 빠진 것`,
  differently: '이 세션이 다르게 한 것',
  youAdded: '직접 더한 것:',
  forNextTime: '다음 버전의 단계 후보',
  skippedStep: (step, label) => `${step}단계 건너뜀, ${label}`,
  justThisTime: '남기지 않으면 이번만',
  feedbackHint: '다음 버전을 위해 남겨 둘 뿐, 지금 바꾸지 않아요.',
}

export const text: Record<Locale, typeof en> = { en, ko }
