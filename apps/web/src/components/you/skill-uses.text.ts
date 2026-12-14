import type { Locale } from '@src/i18n/locale'

const en = {
  used: 'Used in sessions',
  none: 'Not used in a session yet.',
  uses30: (n: number) =>
    n === 1 ? 'used once in 30 days' : `used ${n} times in 30 days`,
  version: (n: number) => `v${n}`,
  followed: (n: number, of: number) => `followed ${n}/${of} steps`,
  offeredNotUsed: 'offered, not used',
  notUsed: 'not used',
  helped: 'Helped',
  notHelped: 'Not really',
  session: 'A session',
}

const ko: typeof en = {
  used: '쓴 세션',
  none: '아직 세션에서 쓴 적이 없어요.',
  uses30: (n) => `30일 동안 ${n}번 씀`,
  version: (n) => `v${n}`,
  followed: (n, of) => `${of}단계 중 ${n}단계 따름`,
  offeredNotUsed: '권했지만 안 씀',
  notUsed: '안 씀',
  helped: '도움 됐어요',
  notHelped: '별로요',
  session: '세션',
}

export const text: Record<Locale, typeof en> = { en, ko }
