import { describe, expect, it } from 'vitest'
import { headlineOf, summaryOf } from './headline'
import { formatBriefing } from './briefing'
import { reportMeta, reportTitle } from './reportDoc'
import type { Report } from '../types'

const report = (overview?: string): Report => ({
  id: 'a', roundLabel: '12/2 09시 회차', confirmedAt: '2026-12-02T00:00:00.000Z', version: 1, keywords: [], items: [], overview,
})

describe('보고 제목', () => {
  it('한 줄이면 제목, 길거나 여러 줄이면 예전 총평으로 본다', () => {
    expect(headlineOf({ overview: '  오전 기업 동향  ' })).toBe('오전 기업 동향')
    expect(headlineOf({ overview: '첫 줄\n둘째 줄' })).toBe('')
    expect(summaryOf({ overview: '첫 줄\n둘째 줄' })).toBe('첫 줄\n둘째 줄')
    expect(summaryOf({ overview: '오전 기업 동향' })).toBe('')
    expect(headlineOf({})).toBe('')
  })
  it('제목이 있으면 문서 제목이 되고 회차 이름은 정보 줄로 간다', () => {
    expect(reportTitle(report('오전 기업 동향'))).toBe('오전 기업 동향')
    expect(reportMeta(report('오전 기업 동향'))).toContain('12/2 09시 회차')
    expect(reportTitle(report())).toBe('뉴스 브리핑 · 12/2 09시 회차')
  })
  it('보고용 복사의 맨 위에 자동으로 붙는다', () => {
    const items = [{ title: '기사', outlet: '매체', url: 'https://example.com/a' }]
    expect(formatBriefing(items, undefined, '오전 기업 동향').startsWith('오전 기업 동향\n\n기사 - 매체')).toBe(true)
    expect(formatBriefing(items, undefined, '  ').startsWith('기사 - 매체')).toBe(true)
  })
})
