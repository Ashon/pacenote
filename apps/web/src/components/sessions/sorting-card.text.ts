import type { Locale } from '@src/i18n/locale'

const en = {
  title: 'Pace suggests',
  readOnly: 'Nothing changes until you apply it.',
  group: 'Group',
  with: (group: string) => `With ${group}`,
  aGroup: 'a group',
  done: 'Close as done',
  dismissed: 'Close: not yours',
  gone: 'Not open any more',
  applied: 'Applied',
  apply: (count: number) =>
    count === 1 ? 'Apply 1 line' : `Apply ${count} lines`,
  allApplied: 'All applied.',
  choose: (title: string) => `Apply: ${title}`,
  tasks: (count: number) => (count === 1 ? '1 task' : `${count} tasks`),
  plan: 'Plan',
  after: (steps: number[]) => `after ${steps.join(', ')}`,
  anyTime: 'any time',
}

const ko: typeof en = {
  title: 'Pace의 정리 제안',
  readOnly: '반영하기 전에는 아무것도 바뀌지 않아요.',
  group: '묶기',
  with: (group) => `${group}에 붙이기`,
  aGroup: '묶음',
  done: '끝난 일로 닫기',
  dismissed: '내 일이 아니라서 닫기',
  gone: '이제 열려 있지 않아요',
  applied: '반영함',
  apply: (count) => `${count}줄 반영`,
  allApplied: '모두 반영했어요.',
  choose: (title) => `반영: ${title}`,
  tasks: (count) => `할 일 ${count}개`,
  plan: '계획',
  after: (steps) => `${steps.join(', ')} 다음`,
  anyTime: '언제든',
}

export const text: Record<Locale, typeof en> = { en, ko }
