import { describe, expect, it } from 'vitest'
import { formatBriefing } from './briefing'
import { findMatches, normalizeUrl } from './dedupe'
import { pickReports, resolveCollectRange } from './ranges'
import type { Article, Report } from '../types'

const art = (title: string, url: string): Article => ({ id: url, title, outlet: 'X', publishedAt: '2026-10-25T00:00:00Z', url })
const report = (id: string, confirmedAt: string, extra: Partial<Report> = {}): Report => ({
  id, roundLabel: id, confirmedAt, version: 1, keywords: [], items: [], ...extra,
})

describe('보고용 복사 형식', () => {
  it('제목 - 매체 / URL, 기사 사이 빈 줄 하나, 번호 없음', () => {
    const out = formatBriefing([
      { title: '가', outlet: 'A', url: 'https://a/1' },
      { title: '나', outlet: 'B', url: 'https://b/2' },
    ])
    expect(out).toBe('가 - A\nhttps://a/1\n\n나 - B\nhttps://b/2')
  })
})

describe('URL 정규화와 중복 판정', () => {
  it('추적 파라미터·www·끝 슬래시는 같은 기사로 본다', () => {
    expect(normalizeUrl('https://www.x.com/a/1/?utm_source=k')).toBe(normalizeUrl('https://x.com/a/1'))
  })
  it('기사 식별 파라미터가 다르면 다른 기사로 본다', () => {
    expect(normalizeUrl('https://x.com/read?oid=1&aid=2')).not.toBe(normalizeUrl('https://x.com/read?oid=1&aid=3'))
  })
  it('같은 URL은 동일, 비슷한 제목은 유사 후보, 무관한 기사는 매칭 없음', () => {
    const refs = [
      { title: '배터리 신공장 부지 확정', outlet: 'A', url: 'https://x.com/1', publishedAt: '', source: 'current' as const },
    ]
    expect(findMatches(art('다른 제목', 'https://x.com/1?utm_x=1'), refs)[0].kind).toBe('same')
    expect(findMatches(art('배터리 신공장 부지 확정…내년 착공', 'https://x.com/2'), refs)[0].kind).toBe('similar')
    expect(findMatches(art('지역 축제 개막 방문객 급증', 'https://x.com/3'), refs)).toHaveLength(0)
  })
})

describe('수집 시간 범위', () => {
  const now = new Date('2026-10-25T09:00:00Z')
  it('최근 16시간과 겹침 수집', () => {
    const r = resolveCollectRange({ mode: 'hours', hours: 16 }, now, 30)
    expect(r.end).toEqual(now)
    expect(r.start.toISOString()).toBe('2026-10-24T16:30:00.000Z')
  })
  it('시작이 종료보다 늦으면 오류', () => {
    expect(() => resolveCollectRange({ mode: 'custom', start: now, end: new Date(now.getTime() - 1) }, now)).toThrow()
  })
})

describe('과거 보고 비교 범위', () => {
  const now = new Date('2026-10-25T09:00:00Z')
  const rs = [
    report('d1-09', '2026-10-24T00:00:00Z'),
    report('d1-13', '2026-10-24T04:00:00Z'),
    report('d1-17', '2026-10-24T08:00:00Z'),
    report('old', '2026-08-01T00:00:00Z'),
  ]
  it('최근 2회차는 전날 회차도 포함한다(날짜로 자르지 않음)', () => {
    expect(pickReports(rs, { mode: 'last', rounds: 2 }, now).map((r) => r.id)).toEqual(['d1-17', 'd1-13'])
  })
  it('최근 1개월은 오래된 보고를 제외한다', () => {
    expect(pickReports(rs, { mode: 'months', months: 1 }, now)).toHaveLength(3)
  })
  it('수정본이 있으면 한 회차로 보고 최신 버전만 쓴다', () => {
    const withEdit = [...rs, report('d1-17-v2', '2026-10-24T09:00:00Z', { baseId: 'd1-17', version: 2 })]
    const ids = pickReports(withEdit, { mode: 'last', rounds: 1 }, now).map((r) => r.id)
    expect(ids).toEqual(['d1-17-v2'])
  })
})
