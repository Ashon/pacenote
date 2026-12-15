import type { TakenOut } from '@src/skills/types'
import { josa } from '@src/i18n/korean'
import type { Locale } from '@src/i18n/locale'

type TakenKind = TakenOut['kind']

const en = {
  // The card
  repeated: 'Repeated work',
  times: (n: number, days: number) =>
    `${n} times in ${Math.round(days / 7)} weeks`,
  eachTime: (steps: string) => `Each time: ${steps}`,
  evidence: (tasks: number, sessions: number) =>
    `Evidence: ${tasks} ${tasks === 1 ? 'task' : 'tasks'}, ${sessions} ${sessions === 1 ? 'session' : 'sessions'}`,
  minutes: (n: number) => `${n} min`,
  noTask: (tool: string) => `${tool} session, no task`,
  lookedAt: (sessions: number, tasks: number, days: number) =>
    `Looked at ${sessions} ${sessions === 1 ? 'session' : 'sessions'} (${tasks} ${tasks === 1 ? 'task' : 'tasks'}) over ${days} days`,
  whyFew: (needed: number) =>
    `Not enough work yet: a suggestion needs ${needed} alike.`,
  whyUnlike: (closest: number, needed: number) =>
    `None alike enough yet: the closest was ${closest} of ${needed}.`,
  whySkipped:
    'The alike ones you dismissed, made a skill of or marked as other work.',
  notTheSame: 'Not the same',
  notTheSameFor: (title: string) => `${title} is not the same work`,
  leftOut: 'Not the same work: left out of the draft',
  undo: 'Undo',
  shared: 'In every one',
  sharedHint: 'steps they share',
  once: 'Once',
  onceHint: 'left out of the draft',
  makeSkill: 'Make it a skill',
  later: 'Later',
  dontAsk: "Don't ask again",
  writtenFrom: (tasks: number, sessions: number) =>
    `The draft is written from ${tasks} ${tasks === 1 ? 'task' : 'tasks'} and ${sessions} ${sessions === 1 ? 'session' : 'sessions'}`,
  // The draft
  draftTitle: 'Make it a skill',
  writing: (ai: string) => `${ai} is writing the draft from what you did…`,
  yourAi: 'Your AI',
  wroteIt: (ai: string, tasks: number, sessions: number) =>
    `${ai} wrote this from ${tasks} ${tasks === 1 ? 'task' : 'tasks'} and ${sessions} ${sessions === 1 ? 'session' : 'sessions'}. Read it and change what you like: nothing is saved until you say.`,
  skillFile: 'SKILL.md',
  sources: 'Where each line came from',
  line: (n: number) => `Line ${n}`,
  changedByYou: 'You changed this line',
  takenOut: 'Taken out',
  takenOutHint: 'Kept out of the skill. Put one back if it belongs there.',
  nothingTakenOut: 'Nothing personal or secret was found.',
  kinds: {
    person: 'A person’s name',
    channel: 'A Slack channel',
    host: 'An internal host',
    url: 'A link',
    email: 'An email address',
    token: 'Looks like a token. Never kept',
  } as Record<TakenKind, string>,
  putBack: 'Put back',
  scope: 'For',
  thisArea: (area: string) => `This project · ${area}`,
  allProjects: 'All projects',
  savedAs: 'Kept as a draft in Skills, linked nowhere yet.',
  discard: 'Discard',
  writeAgain: 'Write again',
  save: 'Save',
  close: 'Close',
  turnOn: 'Turn on the tools that should use it:',
  noTools: 'None of Claude Code, Codex or opencode is on this Mac.',
  openInSkills: 'Open in Skills',
  done: 'Done',
}

const ko: typeof en = {
  repeated: '반복하는 일',
  times: (n, days) => `${Math.round(days / 7)}주 동안 ${n}번`,
  eachTime: (steps) => `매번 한 일: ${steps}`,
  evidence: (tasks, sessions) => `근거: 할 일 ${tasks}개, 세션 ${sessions}개`,
  minutes: (n) => `${n}분`,
  noTask: (tool) => `${tool} 세션 · 할 일 없음`,
  lookedAt: (sessions, tasks, days) =>
    `${days}일 동안 세션 ${sessions}개(할 일 ${tasks}개)를 살펴봤어요`,
  whyFew: (needed) =>
    `아직 일이 적어요. 비슷한 일이 ${needed}번은 있어야 제안해요.`,
  whyUnlike: (closest, needed) =>
    `아직 충분히 비슷한 일이 없어요. 가장 가까운 것이 ${needed}번 중 ${closest}번이었어요.`,
  whySkipped:
    '비슷한 일은 이미 넘겼거나, 스킬로 만들었거나, 다른 일로 표시했어요.',
  notTheSame: '다른 일',
  notTheSameFor: (title) => `${josa(title, '은/는')} 다른 일이에요`,
  leftOut: '다른 일이에요. 초안에서 뺐어요',
  undo: '되돌리기',
  shared: '모두에서',
  sharedHint: '함께 한 단계',
  once: '한 번',
  onceHint: '초안에서 뺀 단계',
  makeSkill: '스킬로 만들기',
  later: '나중에',
  dontAsk: '다시 묻지 않기',
  writtenFrom: (tasks, sessions) =>
    `할 일 ${tasks}개와 세션 ${sessions}개로 초안을 써요`,
  draftTitle: '스킬로 만들기',
  writing: (ai) => `${ai}가 한 일을 바탕으로 초안을 쓰고 있어요…`,
  yourAi: '내 AI',
  wroteIt: (ai, tasks, sessions) =>
    `${ai}가 할 일 ${tasks}개와 세션 ${sessions}개로 썼어요. 읽어 보고 마음대로 고치세요. 저장하기 전에는 아무것도 남지 않아요.`,
  skillFile: 'SKILL.md',
  sources: '줄마다 어디서 왔는지',
  line: (n) => `${n}번째 줄`,
  changedByYou: '직접 고친 줄',
  takenOut: '뺀 것',
  takenOutHint: '스킬에 넣지 않았어요. 들어가야 하는 것이면 다시 넣으세요.',
  nothingTakenOut: '사람 이름이나 비밀 같은 것은 없었어요.',
  kinds: {
    person: '사람 이름',
    channel: 'Slack 채널',
    host: '내부 호스트',
    url: '링크',
    email: '이메일 주소',
    token: '토큰처럼 보여요. 넣지 않아요',
  },
  putBack: '다시 넣기',
  scope: '적용 범위',
  thisArea: (area) => `이 프로젝트 · ${area}`,
  allProjects: '모든 프로젝트',
  savedAs: '스킬에 초안으로 저장했어요. 아직 어디에도 연결하지 않았어요.',
  discard: '버리기',
  writeAgain: '다시 쓰기',
  save: '저장',
  close: '닫기',
  turnOn: '이 스킬을 쓸 도구를 켜 주세요:',
  noTools: '이 Mac에는 Claude Code, Codex, opencode가 없어요.',
  openInSkills: '스킬에서 열기',
  done: '완료',
}

export const text: Record<Locale, typeof en> = { en, ko }
