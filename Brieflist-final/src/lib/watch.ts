// 관심 기업과 중요 표시. 모두 글자 일치 규칙이며 내용을 판단하지 않는다.
import type { Article } from '../types'

export const MAX_COMPANIES = 20

// 쉼표로 여러 곳을 한 번에 넣을 수 있다. 두 글자 미만은 너무 많이 걸려 받지 않는다.
export function addNames(list: string[], input: string, max = MAX_COMPANIES): string[] {
  const next = [...list]
  for (const raw of input.split(/[,\n]/)) {
    const name = raw.trim().slice(0, 30)
    if (name.length >= 2 && next.length < max && !next.some((n) => n.toLowerCase() === name.toLowerCase())) next.push(name)
  }
  return next
}

export const IMPORTANT_WORDS = [
  '유상증자', '무상감자', '감자결정', '전환사채', '신주인수권', '합병', '분할결정', '영업양수', '영업양도',
  '최대주주 변경', '대표이사 변경', '횡령', '배임', '소송', '가처분', '압수수색', '과징금', '영업정지',
  '거래정지', '상장폐지', '관리종목', '불성실공시', '회생절차', '파산', '부도', '리콜', '해킹', '정보 유출',
]

// DART 보고서명은 띄어쓰기가 없는 경우가 많아 공백을 빼고 비교한다.
const squash = (s: string) => s.replace(/\s+/g, '').toLowerCase()

export function importantWord(title: string, extra: string[] = []): string | undefined {
  const hay = squash(title)
  return [...extra, ...IMPORTANT_WORDS].find((w) => squash(w) && hay.includes(squash(w)))
}

export type Group = 'news' | 'press' | 'filing'
export const GROUP_LABEL: Record<Group, string> = { news: '뉴스', press: '보도자료', filing: '공시' }

export const groupOf = (a: Article, pressNames: string[]): Group =>
  a.via === 'dart' ? 'filing' : pressNames.includes(a.outlet) ? 'press' : 'news'

// 제목·설명, 공시는 회사명까지 본다.
export const mentions = (a: Article, name: string) =>
  `${a.title} ${a.summary ?? ''} ${a.via === 'dart' ? a.outlet : ''}`.toLowerCase().includes(name.toLowerCase())
