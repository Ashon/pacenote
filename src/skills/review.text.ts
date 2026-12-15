import type { Locale } from '../i18n/locale.js'

// What the recap says of your skills (review.ts, tune.ts)
const en = {
  // A look's line: the signal
  skipped: (n: number, of: number, step: number, label: string) =>
    n === of
      ? `Your last ${n} sessions skipped step ${step} · ${label}`
      : `${n} of your last ${of} sessions skipped step ${step} · ${label}`,
  added: (n: number, of: number) =>
    `You asked for more after it in ${n} of ${of} sessions`,
  kept: (n: number) => `You kept steps for its next version at ${n} wrap-ups`,
  notInvoked: (n: number, of: number) =>
    `It fit ${of} sessions and went unused in ${n}`,
  wrongWork: (n: number) => `Loaded in ${n} sessions on work it isn't for`,
  wider: (areas: string, scope: string) =>
    `Used in ${areas} too, outside ${scope}`,
  together: (other: string, n: number) =>
    `Always used with ${other}: ${n} sessions together`,
  unused: 'Not used in 30 days',
  unusedSince: (day: string) => `Not used since ${day}`,
  // A session behind a look
  noteSkipped: (step: number, label: string) =>
    `Skipped step ${step} · ${label}`,
  noteAdded: (asked: string) => `You asked: ${asked}`,
  noteKept: (step: string) => `You kept: ${step}`,
  noteNotInvoked: 'It fit and went unused',
  noteWrongWork: "Loaded on work it isn't for",
  noteWider: (area: string) => `Used in ${area}`,
  noteTogether: (other: string) => `Used with ${other}`,
  // The month's table: what to fix next
  nextSkipped: (step: number, label: string, n: number) =>
    `Drop or fix step ${step}: ${label} (skipped ${n} times)`,
  nextKept: (step: string, n: number) =>
    `Add step: ${step} (you kept it ${n} times)`,
  nextAdded: (n: number) => `Add what you asked for after it (${n} times)`,
  nextNotInvoked: (n: number) =>
    `Its description misses this work: ${n} sessions did not pick it`,
  nextWrongWork: (n: number) =>
    `Narrow its description: loaded on other work ${n} times`,
  nextWider: (areas: string) => `Widen its scope to ${areas}`,
  nextTogether: (other: string) => `Merge with ${other}?`,
  nextUnused: 'Unused 30 days: rest it',
  nextNothing: 'Nothing to change',
  nextHelped: (n: number, of: number) =>
    `Helped ${n} of ${of}: ask your AI what to change`,
  monthSummary: (used: number, could: number) =>
    could
      ? `${used} sessions used one · ${could} more could have`
      : `${used} sessions used one`,
  // After a change
  fit: (n: number, of: number) => `${n} of ${of}`,
  helpedOf: (n: number, of: number) => `${n} of ${of}`,
  none: '–',
  source: (sessions: number, wrapUps: number) =>
    wrapUps
      ? `From ${sessions} sessions and what you said at ${wrapUps} wrap-ups`
      : `From ${sessions} sessions`,
  notEnough: (before: number, after: number) =>
    `Not enough sessions yet: ${before} before, ${after} after`,
  changedTo: (version: number) => `Changed to v${version}`,
  // A tune
  tuneWhy: (day: string, line: string) => `From the recap of ${day}: ${line}`,
  tuneFrom: (n: number, day: string) => `From ${n} sessions since ${day}`,
  noEvidence: 'No session used this skill on its current version lately',
  noTune: 'Your AI wrote no change. Ask again?',
  tuneMoved: (version: number) =>
    `The skill is at v${version} now: ask for a change again`,
  notALook: 'That card is gone. Open the recap again.',
  noSession: 'No session behind this line',
  tooLong: 'Your AI wrote more lines than a change keeps. Ask again?',
  tuneGone: 'That change is gone: ask your AI for one again',
  changedSince: 'The skill changed since this was proposed: ask again',
  unsourcedLeft: (lines: number[]) =>
    `${lines.length === 1 ? 'Line' : 'Lines'} ${lines.join(', ')} ${lines.length === 1 ? 'has' : 'have'} no source in your sessions: change or remove ${lines.length === 1 ? 'it' : 'them'} to save`,
}

const ko: typeof en = {
  skipped: (n, of, step, label) =>
    n === of
      ? `최근 세션 ${n}개가 모두 ${step}단계를 건너뛰었어요 · ${label}`
      : `최근 세션 ${of}개 중 ${n}개가 ${step}단계를 건너뛰었어요 · ${label}`,
  added: (n, of) => `세션 ${of}개 중 ${n}개에서 스킬이 돈 뒤 더 부탁했어요`,
  kept: (n) => `마무리 ${n}번에서 다음 버전의 단계를 남겼어요`,
  notInvoked: (n, of) => `맞는 세션 ${of}개 중 ${n}개에서 쓰지 않았어요`,
  wrongWork: (n) => `맞지 않는 일의 세션 ${n}개에서 불러왔어요`,
  wider: (areas, scope) => `${scope} 밖의 ${areas}에서도 썼어요`,
  together: (other, n) => `늘 ${other}와 함께 썼어요: 세션 ${n}개`,
  unused: '30일 동안 쓰지 않았어요',
  unusedSince: (day) => `${day} 이후 쓰지 않았어요`,
  noteSkipped: (step, label) => `${step}단계를 건너뜀 · ${label}`,
  noteAdded: (asked) => `더 부탁함: ${asked}`,
  noteKept: (step) => `남김: ${step}`,
  noteNotInvoked: '맞았지만 쓰지 않음',
  noteWrongWork: '맞지 않는 일에서 불러옴',
  noteWider: (area) => `${area}에서 씀`,
  noteTogether: (other) => `${other}와 함께 씀`,
  nextSkipped: (step, label, n) =>
    `${step}단계를 빼거나 고치기: ${label} (${n}번 건너뜀)`,
  nextKept: (step, n) => `단계 더하기: ${step} (${n}번 남김)`,
  nextAdded: (n) => `스킬이 돈 뒤 부탁한 것 더하기 (${n}번)`,
  nextNotInvoked: (n) => `설명이 이 일을 놓쳐요: 세션 ${n}개가 고르지 않았어요`,
  nextWrongWork: (n) => `설명 좁히기: 다른 일에서 ${n}번 불러왔어요`,
  nextWider: (areas) => `범위를 ${areas}까지 넓히기`,
  nextTogether: (other) => `${other}와 합칠까요?`,
  nextUnused: '30일 동안 안 씀: 쉬게 하기',
  nextNothing: '바꿀 것 없음',
  nextHelped: (n, of) => `${of}번 중 ${n}번 도움: AI에게 고칠 점 묻기`,
  monthSummary: (used, could) =>
    could
      ? `세션 ${used}개가 스킬을 썼어요 · ${could}개가 더 쓸 수 있었어요`
      : `세션 ${used}개가 스킬을 썼어요`,
  fit: (n, of) => `${of}번 중 ${n}번`,
  helpedOf: (n, of) => `${of}번 중 ${n}번`,
  none: '–',
  source: (sessions, wrapUps) =>
    wrapUps
      ? `세션 ${sessions}개와 마무리 ${wrapUps}번에 한 말로`
      : `세션 ${sessions}개로`,
  notEnough: (before, after) =>
    `아직 세션이 모자라요: 전 ${before}개, 후 ${after}개`,
  changedTo: (version) => `v${version}로 바뀜`,
  tuneWhy: (day, line) => `${day} 회고에서: ${line}`,
  tuneFrom: (n, day) => `${day} 이후 세션 ${n}개로`,
  noEvidence: '최근 이 스킬의 지금 버전을 쓴 세션이 없어요',
  noTune: 'AI가 고친 것을 쓰지 않았어요. 다시 부탁할까요?',
  tuneMoved: (version) =>
    `스킬이 이제 v${version}이에요: 고칠 점을 다시 부탁하세요`,
  notALook: '그 카드는 없어졌어요. 회고를 다시 여세요.',
  noSession: '이 줄의 근거가 된 세션이 없어요',
  tooLong: 'AI가 변경에 담을 수 있는 것보다 많은 줄을 썼어요. 다시 부탁할까요?',
  tuneGone: '그 변경은 없어졌어요: AI에게 다시 부탁하세요',
  changedSince: '제안된 뒤 스킬이 바뀌었어요: 다시 부탁하세요',
  unsourcedLeft: (lines) =>
    `${lines.join(', ')}번째 줄은 세션에 근거가 없어요: 고치거나 지워야 저장할 수 있어요`,
}

export const text: Record<Locale, typeof en> = { en, ko }

export const reviewWords = (locale: Locale = 'en') => text[locale]
