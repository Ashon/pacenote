import type { Locale } from '@src/i18n/locale'

/** A group that is a plan, in Todo (plan-steps.tsx) */
const en = {
  plan: 'Plan',
  state: { done: 'Done', next: 'Next', waiting: 'Waits' } as Record<
    'done' | 'next' | 'waiting',
    string
  >,
  after: (steps: number[]) => `after ${steps.join(', ')}`,
  prepare: 'Prepare session',
  prepareFor: (title: string) => `Prepare a session for: ${title}`,
  chain: 'Start the next step when I wrap one up',
  chainWhy:
    'When you wrap a step up in its session, the step after it starts in its project with how this one ended. Never while another session writes there.',
  /** Pace's line under the group */
  ready: (done: number[], next: number[]) =>
    done.length
      ? `Step ${done.join(', ')} is done; step ${next.join(', ')} can start.`
      : `Step ${next.join(', ')} can start.`,
  started: (step: number) => `Step ${step} started in its project.`,
  openIt: 'Open it',
  busy: (step: number) =>
    `Step ${step} did not start: another session is writing in its project.`,
  folder: (step: number) =>
    `Step ${step} did not start: its project has no folder yet.`,
  failed: (step: number) => `Step ${step} could not start.`,
}

const ko: typeof en = {
  plan: '계획',
  state: { done: '끝남', next: '다음', waiting: '기다림' },
  after: (steps) => `${steps.join(', ')} 다음`,
  prepare: '세션 준비',
  prepareFor: (title) => `세션 준비: ${title}`,
  chain: '한 단계를 마무리하면 다음 단계 이어서 시작',
  chainWhy:
    '세션에서 한 단계를 마무리하면, 다음 단계가 그 프로젝트에서 앞 단계가 어떻게 끝났는지를 받아 시작돼요. 그 프로젝트에 다른 세션이 쓰고 있을 때는 시작하지 않아요.',
  ready: (done, next) =>
    done.length
      ? `${done.join(', ')}단계가 끝났고 ${next.join(', ')}단계를 시작할 수 있어요.`
      : `${next.join(', ')}단계를 시작할 수 있어요.`,
  started: (step) => `${step}단계를 그 프로젝트에서 시작했어요.`,
  openIt: '열기',
  busy: (step) =>
    `${step}단계는 그 프로젝트에 다른 세션이 쓰고 있어서 시작하지 않았어요.`,
  folder: (step) =>
    `${step}단계는 프로젝트 폴더가 아직 없어서 시작하지 않았어요.`,
  failed: (step) => `${step}단계 세션을 시작하지 못했어요.`,
}

export const text: Record<Locale, typeof en> = { en, ko }
