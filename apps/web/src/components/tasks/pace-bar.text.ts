import type { Locale } from '@src/i18n/locale'

const en = {
  title: 'Sort out with Pace',
  scope: (tasks: number, projects: number) =>
    `Pace reads your ${tasks} open ${tasks === 1 ? 'task' : 'tasks'}` +
    (projects
      ? ` and ${projects} ${projects === 1 ? 'project' : 'projects'}`
      : '') +
    ', and suggests. It changes nothing until you apply it.',
  placeholder: 'Ask Pace about your tasks…',
  send: 'Ask Pace',
  asks: [
    'Sort out what is scattered',
    'What comes first this week?',
    'What can I close?',
  ],
}

const ko: typeof en = {
  title: 'Pace와 정리하기',
  scope: (tasks, projects) =>
    `Pace가 열린 할 일 ${tasks}개` +
    (projects ? `와 프로젝트 ${projects}개` : '') +
    '를 읽고 제안해요. 반영하기 전에는 아무것도 바뀌지 않아요.',
  placeholder: 'Pace에게 할 일을 물어보세요…',
  send: 'Pace에게 묻기',
  asks: [
    '흩어진 일을 정리해 줘',
    '이번 주에 뭐부터 할까?',
    '닫아도 되는 일은?',
  ],
}

export const text: Record<Locale, typeof en> = { en, ko }
