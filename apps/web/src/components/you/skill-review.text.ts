import type { Locale } from '@src/i18n/locale'

type Verdict = 'working' | 'tune' | 'rest'
type Row = 'fit' | 'steps' | 'added' | 'helped'

const en = {
  toLook: 'A skill to look at',
  unused: 'Not used for 30 days',
  lastUsed: (day: string) => `last used ${day}`,
  inTools: (tools: string) => `in ${tools}`,
  evidence: (n: number) => (n === 1 ? 'The session' : `The ${n} sessions`),
  session: 'A session',
  tuneIt: 'Tune it',
  notNow: 'Not now',
  restIt: 'Rest it',
  keep: 'Keep',
  openSkill: 'Open the skill',
  restNote: (tools: string) =>
    tools
      ? `Resting takes it out of ${tools}. It stays in Skills, and comes back with one click.`
      : 'Resting keeps it in Skills, linked nowhere, and it comes back with one click.',
  // The tune sheet
  tuneTitle: (name: string) => `Tune ${name}`,
  changes: 'Changes',
  whole: 'SKILL.md',
  view: 'Show',
  noChange: 'No change from the version you have.',
  folded: 'Lines without a change',
  writeAgain: 'Write again',
  saveAs: (n: number) => `Save as v${n}`,
  unsourcedBlocks: 'Edit or remove the lines no session is behind to save.',
  savedAs: (name: string, n: number) =>
    `${name} is v${n} now. The one before stays in its history to go back to.`,
  done: 'Done',
  openInSkills: 'Open in Skills',
  updateSuggested: 'Update suggested',
  review: 'Review the change',
  // After a change
  afterTuning: 'After tuning',
  since: (n: number, day: string) => `v${n} since ${day}`,
  before: (n: number) => `v${n}, before`,
  after: (n: number) => `v${n}, after`,
  rows: {
    fit: 'Fitted and used',
    steps: 'Steps followed',
    added: 'Steps you added in the session',
    helped: 'Helped',
  } as Record<Row, string>,
  better: 'Better',
  worse: 'Worse',
  keepIt: (n: number) => `Keep v${n}`,
  backTo: (n: number) => `Back to v${n}`,
  worseNote: (n: number) => `v${n} did worse. Go back?`,
  // The month
  month: 'Skills this month',
  skill: 'Skill',
  uses: 'Uses',
  steps: 'Steps',
  helped: 'Helped',
  notUsed: 'Not used',
  verdict: 'Verdict',
  was: (n: number) => `${n} last month`,
  verdicts: { working: 'Working', tune: 'Tune', rest: 'Rest' } as Record<
    Verdict,
    string
  >,
  monthLegend:
    'Uses with last month beside them · Steps: how many of its steps the sessions followed · Not used: sessions it fitted that went without it',
}

const ko: typeof en = {
  toLook: '살펴볼 스킬',
  unused: '30일 동안 안 씀',
  lastUsed: (day) => `마지막 사용 ${day}`,
  inTools: (tools) => `${tools}에 연결됨`,
  evidence: (n) => (n === 1 ? '그 세션' : `그 세션 ${n}개`),
  session: '세션',
  tuneIt: '고치기',
  notNow: '나중에',
  restIt: '쉬게 하기',
  keep: '그대로 두기',
  openSkill: '스킬 열기',
  restNote: (tools) =>
    tools
      ? `쉬게 하면 ${tools}에서 빠져요. Skills에는 남고, 한 번에 다시 쓸 수 있어요.`
      : '쉬게 해도 Skills에는 남고, 한 번에 다시 쓸 수 있어요.',
  tuneTitle: (name) => `${name} 고치기`,
  changes: '바뀐 곳',
  whole: 'SKILL.md',
  view: '보기',
  noChange: '지금 버전과 달라진 곳이 없어요.',
  folded: '바뀌지 않은 줄',
  writeAgain: '다시 쓰기',
  saveAs: (n) => `v${n}로 저장`,
  unsourcedBlocks: '근거 세션이 없는 줄을 고치거나 지워야 저장할 수 있어요.',
  savedAs: (name, n) =>
    `${name}는 이제 v${n}예요. 이전 버전은 기록에 남아 되돌릴 수 있어요.`,
  done: '완료',
  openInSkills: 'Skills에서 열기',
  updateSuggested: '고칠 곳 제안',
  review: '바뀐 곳 보기',
  afterTuning: '고친 뒤',
  since: (n, day) => `${day}부터 v${n}`,
  before: (n) => `v${n}, 전`,
  after: (n) => `v${n}, 후`,
  rows: {
    fit: '맞을 때 쓴 비율',
    steps: '따른 단계',
    added: '세션에서 직접 더한 단계',
    helped: '도움 됨',
  },
  better: '나아짐',
  worse: '나빠짐',
  keepIt: (n) => `v${n} 유지`,
  backTo: (n) => `v${n}로 되돌리기`,
  worseNote: (n) => `v${n}가 더 나빴어요. 되돌릴까요?`,
  month: '이번 달 스킬',
  skill: '스킬',
  uses: '사용',
  steps: '단계',
  helped: '도움',
  notUsed: '안 씀',
  verdict: '판단',
  was: (n) => `지난달 ${n}`,
  verdicts: { working: '잘 됨', tune: '고치기', rest: '쉬게 하기' },
  monthLegend:
    '사용: 지난달과 함께 · 단계: 세션이 따른 단계의 비율 · 안 씀: 맞았지만 쓰지 않은 세션',
}

export const text: Record<Locale, typeof en> = { en, ko }
