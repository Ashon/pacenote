import type { Locale } from '../i18n/locale.js'

const en = {
  // Why a change to a skill did not happen, as the app shows it
  badName: (name: string) =>
    `"${name}" can't be a skill's name: use lower-case letters, digits and - (up to 64).`,
  nameKept: (name: string) => `You already have a skill named "${name}".`,
  nameKeptDeleted: (name: string) =>
    `A deleted skill is named "${name}": bring it back, or pick another name.`,
  noDescription: 'Say in a line what the skill is for and when to use it.',
  noSkill: (name: string) => `There is no skill named "${name}".`,
  renamed: (name: string) =>
    `SKILL.md has to keep the name "${name}": the tools find it by that name.`,
  noVersion: (version: number) => `Version ${version} isn't kept anymore.`,
  moved: (version: number) =>
    `The skill is at v${version} now: it changed meanwhile.`,
  notFound: 'That skill is no longer there.',
  taken: (name: string) =>
    `A skill of yours named "${name}" is already there, so nothing was linked.`,
  noFolder: (repo: string) => `${repo} has no folder on this Mac.`,
  noTool: 'That tool is not on this Mac.',
  deleted: (name: string) => `"${name}" is deleted: bring it back first.`,
  linksOutside: (name: string) =>
    `"${name}" links to files outside its folder, so it wasn't copied: copy those files into the skill's folder first.`,
  badInput: "That change to a skill can't be made.",
  // What went wrong with the files, as the app shows it
  noSkillMd: (where: string) => `${where} has no SKILL.md.`,
  noAccess: (where: string) => `Pacenote may not read or write ${where}.`,
  notAFolder: (where: string) => `${where} is a file where a folder should be.`,
  exists: (where: string) => `${where} is already there.`,
  filesFailed: "Pacenote couldn't change the skill's files.",
  // Where a line of a drafted skill came from
  fromAll: (count: number) => `All ${count} sessions`,
  fromSession: (title: string, day: string) => `Session: ${title}, ${day}`,
  fromTask: (title: string, day: string) => `Task: ${title}, ${day}`,
  noSource: 'No source: it named none of these sessions',
  // Skills in sessions (offer.ts, uses.ts)
  noSession: 'That session is no longer there.',
  fitsThisTask: 'Fits this task',
  madeFromLikeThis: 'Made from tasks like this one',
  usedTimes: (count: number) =>
    count
      ? `Used ${count === 1 ? 'once' : `${count} times`} in 30 days`
      : 'Not used in 30 days',
  helped: (count: number, of: number) => `helped ${count} of ${of}`,
  offeredUnused: (count: number) =>
    `offered ${count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`} and not used`,
  fitUnused: (count: number) =>
    `fit ${count === 1 ? 'one more session' : `${count} more sessions`} without being used`,
  // Repeated work
  noRepeat: 'That suggestion is no longer there.',
  noDraft: 'Your AI wrote no skill from those sessions. Try again.',
  sessionsGone: "Those sessions' logs are gone from this Mac.",
}

const ko: typeof en = {
  badName: (name) =>
    `"${name}"은(는) 스킬 이름으로 쓸 수 없어요: 영문 소문자, 숫자, -만 써 주세요(64자까지).`,
  nameKept: (name) => `"${name}" 스킬이 이미 있어요.`,
  nameKeptDeleted: (name) =>
    `지운 스킬 중에 "${name}"이(가) 있어요: 되살리거나 다른 이름을 골라 주세요.`,
  noDescription: '스킬이 무엇을 위한 것이고 언제 쓰는지 한 줄로 적어 주세요.',
  noSkill: (name) => `"${name}" 스킬이 없어요.`,
  renamed: (name) =>
    `SKILL.md의 이름은 "${name}"(으)로 두어야 해요: 도구가 그 이름으로 찾아요.`,
  noVersion: (version) => `${version}번째 판은 더 이상 남아 있지 않아요.`,
  moved: (version) => `스킬이 그사이 바뀌어 이제 v${version}이에요.`,
  notFound: '그 스킬이 더 이상 거기 없어요.',
  taken: (name) => `"${name}"(이)라는 내 스킬이 이미 있어서 연결하지 않았어요.`,
  noFolder: (repo) => `이 Mac에 ${repo} 폴더가 없어요.`,
  noTool: '이 Mac에 그 도구가 없어요.',
  deleted: (name) => `"${name}"은(는) 지운 스킬이에요: 먼저 되살려 주세요.`,
  linksOutside: (name) =>
    `"${name}"은(는) 폴더 밖의 파일에 링크돼 있어서 복사하지 않았어요: 그 파일을 먼저 스킬 폴더 안에 넣어 주세요.`,
  badInput: '스킬을 그렇게 바꿀 수 없어요.',
  noSkillMd: (where) => `${where}에 SKILL.md가 없어요.`,
  noAccess: (where) => `Pacenote가 ${where}을(를) 읽거나 쓸 수 없어요.`,
  notAFolder: (where) => `${where}은(는) 폴더여야 하는데 파일이에요.`,
  exists: (where) => `${where}이(가) 이미 있어요.`,
  filesFailed: 'Pacenote가 스킬 파일을 바꾸지 못했어요.',
  fromAll: (count) => `세션 ${count}개 모두`,
  fromSession: (title, day) => `세션: ${title}, ${day}`,
  fromTask: (title, day) => `할 일: ${title}, ${day}`,
  noSource: '출처 없음: 이 세션들 중 어느 것도 가리키지 않아요',
  noSession: '그 세션은 이제 없어요.',
  fitsThisTask: '이 할 일에 맞아요',
  madeFromLikeThis: '이런 할 일들로 만든 스킬이에요',
  usedTimes: (count) =>
    count ? `30일 동안 ${count}번 썼어요` : '30일 동안 쓰지 않았어요',
  helped: (count, of) => `${of}번 중 ${count}번 도움이 됐어요`,
  offeredUnused: (count) => `${count}번 제안했지만 쓰지 않았어요`,
  fitUnused: (count) => `맞는 세션 ${count}개에서 쓰지 않았어요`,
  noRepeat: '그 제안은 이제 없어요.',
  noDraft: 'AI가 그 세션들로 스킬을 쓰지 못했어요. 다시 해 보세요.',
  sessionsGone: '그 세션들의 기록이 이 Mac에 더는 없어요.',
}

export const text: Record<Locale, typeof en> = { en, ko }

/** The words in a locale, English unless told */
export const skillsWords = (locale: Locale = 'en') => text[locale]
