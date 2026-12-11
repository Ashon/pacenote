import { josa } from '@src/i18n/korean'
import type { Locale } from '@src/i18n/locale'
import type { NoteField } from '@src/you/types'

const en = {
  title: 'Note',
  noteFor: (area: string) => `Note for ${area}`,
  /** when: "2 days ago" */
  written: (when: string) => `written ${when}`,
  /** when: "2 days ago" */
  paceWrote: (when: string) => `Pace kept it ${when}`,
  empty:
    'Nothing kept yet. What you write here goes to a new session on a task in this area, so it starts knowing where the project stands. Pace keeps it up to date as you wrap up work here.',
  changed: 'changed',
  /** fields: ["In progress", "Next"] */
  paceChanged: (fields: string[]) =>
    `Pace changed ${fields.join(', ')} as work here wrapped up.`,
  undo: 'Undo',
  notUndone: 'Could not undo it. Try again.',
  write: 'Write a note',
  edit: 'Edit',
  talk: 'Talk with Pace',
  talkAsk: (area: string) =>
    `Let's sort out what is open in ${area}, and what comes next.`,
  hint: 'Keep it short: a new session reads all of it before it starts. Leave a line empty to leave it out.',
  fields: {
    goal: 'Goal',
    doing: 'In progress',
    stuck: 'Stuck',
    next: 'Next',
    know: 'Good to know',
  } satisfies Record<NoteField, string>,
  placeholders: {
    goal: 'What this project is for right now',
    doing: 'What is being worked on',
    stuck: 'What is waiting, and on whom',
    next: 'What comes after',
    know: 'How to build and test, where things are, what not to touch',
  } satisfies Record<NoteField, string>,
  chars: (n: number, most: number) => `${n} of ${most} characters`,
  tooLong: (n: number, most: number) =>
    `${n} of ${most} characters: too long to keep`,
  cancel: 'Cancel',
  save: 'Save',
  notSaved: 'Could not keep the note. Try again.',
}

const ko: typeof en = {
  title: '노트',
  noteFor: (area) => `${area} 노트`,
  written: (when) => `${when} 씀`,
  paceWrote: (when) => `${when} Pace가 고침`,
  empty:
    '아직 적은 것이 없어요. 여기에 적은 내용은 이 영역의 할 일로 새 세션을 열 때 함께 전달돼서, 세션이 프로젝트 상황을 알고 시작해요. 이 영역의 일을 마무리할 때마다 Pace가 고쳐 둬요.',
  changed: '고침',
  paceChanged: (fields) =>
    `이 영역의 일을 마무리하면서 Pace가 ${josa(fields.join(', '), '을/를')} 고쳤어요.`,
  undo: '되돌리기',
  notUndone: '되돌리지 못했어요. 다시 시도해 주세요.',
  write: '노트 쓰기',
  edit: '고치기',
  talk: 'Pace와 이야기',
  talkAsk: (area) => `${area}에 열린 일과 다음에 할 일을 같이 정리해 줘.`,
  hint: '짧게 적어 주세요. 새 세션이 시작하기 전에 전부 읽어요. 비워 둔 칸은 빠져요.',
  fields: {
    goal: '목표',
    doing: '진행 중',
    stuck: '막힌 것',
    next: '다음',
    know: '알아 둘 것',
  },
  placeholders: {
    goal: '지금 이 프로젝트가 하려는 것',
    doing: '작업 중인 것',
    stuck: '기다리는 것과 누구를 기다리는지',
    next: '그다음에 할 것',
    know: '빌드와 테스트 방법, 어디에 무엇이 있는지, 건드리면 안 되는 것',
  },
  chars: (n, most) => `${n}/${most}자`,
  tooLong: (n, most) => `${n}/${most}자: 너무 길어서 저장할 수 없어요`,
  cancel: '취소',
  save: '저장',
  notSaved: '노트를 저장하지 못했어요. 다시 시도해 주세요.',
}

export const text: Record<Locale, typeof en> = { en, ko }
