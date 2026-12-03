import { describe, expect, it } from 'vitest'
import { addNames, groupOf, importantWord, mentions } from './watch'
import type { Article } from '../types'

const article = (over: Partial<Article>): Article => ({
  id: '1', title: '', outlet: '', publishedAt: '', url: 'https://example.com', summary: '', ...over,
})

describe('관심 기업', () => {
  it('쉼표로 여러 곳을 넣고 중복·한 글자는 버린다', () => {
    expect(addNames(['한빛전자'], '미래테크, 한빛전자 , 가, kt, KT')).toEqual(['한빛전자', '미래테크', 'kt'])
  })
  it('최대 개수를 넘기지 않는다', () => {
    expect(addNames([], 'aa,bb,cc', 2)).toEqual(['aa', 'bb'])
  })
  it('공시는 회사명으로도 찾고, 뉴스는 매체명은 보지 않는다', () => {
    expect(mentions(article({ title: '유상증자결정', outlet: '한빛전자', via: 'dart' }), '한빛전자')).toBe(true)
    expect(mentions(article({ title: '시황', outlet: '한빛전자' }), '한빛전자')).toBe(false)
  })
  it('출처에 따라 묶음을 나눈다', () => {
    expect(groupOf(article({ via: 'dart' }), ['A 보도자료'])).toBe('filing')
    expect(groupOf(article({ outlet: 'A 보도자료' }), ['A 보도자료'])).toBe('press')
    expect(groupOf(article({ outlet: 'B일보' }), ['A 보도자료'])).toBe('news')
  })
})

describe('중요 표시', () => {
  it('띄어쓰기가 달라도 찾는다', () => {
    expect(importantWord('대표이사변경(안내공시)')).toBe('대표이사 변경')
    expect(importantWord('주요사항보고서(유상증자결정)')).toBe('유상증자')
  })
  it('직접 넣은 단어를 먼저 알려 준다', () => {
    expect(importantWord('한빛전자 공장 화재 소송', ['화재'])).toBe('화재')
  })
  it('해당 단어가 없으면 표시하지 않는다', () => {
    expect(importantWord('감자 가격 상승')).toBeUndefined()
  })
})
