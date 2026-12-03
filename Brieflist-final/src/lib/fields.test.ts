import { describe, expect, it } from 'vitest'
import { formatBriefing } from './briefing'
import { buildExportRows, exportHeader } from './export'
import { DEFAULT_COPY, DEFAULT_EXPORT, formatDate, loadFields, toggleField } from './fields'
import type { Report } from '../types'

const iso = new Date(2026, 9, 25, 15, 12).toISOString() // 이 기기 시간대 기준
const items = [{ title: '가나다', outlet: 'A매체', url: 'https://x/1', publishedAt: iso }]

describe('필드 선택: 보고용 복사', () => {
  it('기본값은 기존 형식(제목 - 매체 / URL)과 같다', () => {
    expect(formatBriefing(items)).toBe('가나다 - A매체\nhttps://x/1')
    expect(formatBriefing(items, DEFAULT_COPY)).toBe('가나다 - A매체\nhttps://x/1')
  })
  it('URL을 끄면 제목 줄만, 날짜를 켜면 첫 줄 끝에 붙는다', () => {
    expect(formatBriefing(items, { ...DEFAULT_COPY, url: false })).toBe('가나다 - A매체')
    expect(formatBriefing(items, { ...DEFAULT_COPY, date: true })).toBe(`가나다 - A매체 (${formatDate(iso)})\nhttps://x/1`)
  })
  it('제목을 끄면 매체만, 매체까지 끄고 URL만 고르면 URL만 복사된다', () => {
    expect(formatBriefing(items, { title: false, outlet: true, url: false, date: false })).toBe('A매체')
    expect(formatBriefing(items, { title: false, outlet: false, url: true, date: false })).toBe('https://x/1')
  })
  it('날짜 정보가 없으면 빈 괄호를 만들지 않는다', () => {
    expect(formatBriefing([{ title: '가', outlet: '', url: 'https://x' }], { ...DEFAULT_COPY, date: true })).toBe('가\nhttps://x')
  })
})

describe('필드 선택: 엑셀', () => {
  const rep: Report = { id: 'r', roundLabel: 'r', confirmedAt: iso, version: 1, keywords: [], items: [{ order: 1, title: '가', outlet: '매체', url: 'https://x', publishedAt: iso }] }
  it('기본은 제목·URL·날짜, 열 순서는 항상 제목·매체·URL·날짜', () => {
    expect(exportHeader(DEFAULT_EXPORT)).toEqual(['제목', '기사 URL', '날짜'])
    expect(buildExportRows([rep], DEFAULT_EXPORT)[0]).toEqual(['가', 'https://x', formatDate(iso)])
    expect(buildExportRows([rep], { title: true, outlet: true, url: true, date: true })[0]).toEqual(['가', '매체', 'https://x', formatDate(iso)])
  })
  it('헤더와 각 행의 칸 수가 같다', () => {
    const f = { title: false, outlet: true, url: false, date: true }
    expect(exportHeader(f)).toHaveLength(buildExportRows([rep], f)[0].length)
  })
})

describe('선택 상태 관리', () => {
  it('마지막 하나는 끌 수 없다', () => {
    const one = { title: true, outlet: false, url: false, date: false }
    expect(toggleField(one, 'title')).toEqual(one)
    expect(toggleField(one, 'url')).toEqual({ ...one, url: true })
  })
  it('저장소를 못 읽으면 기본값으로 돌아간다', () => {
    expect(loadFields('없는 키', DEFAULT_COPY)).toEqual(DEFAULT_COPY)
  })
})
