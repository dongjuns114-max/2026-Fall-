import { describe, expect, it } from 'vitest'
import { deleteLines, joinBrokenLines, replaceAll, segments, stripMarks, tidyBlankLines, toggleHighlight } from './edit'
import { articlesHtml, articlesText, buildArticlesDocx } from './articleDoc'
import { buildBackup, parseBackup } from './backup'
import { latestClock } from './ranges'

describe('편집 도구', () => {
  it('형광펜을 칠하고 다시 누르면 지운다', () => {
    const on = toggleHighlight('매출이 늘었다', 0, 3)
    expect(on.text).toBe('==매출이== 늘었다')
    expect(toggleHighlight(on.text, on.start, on.end).text).toBe('매출이 늘었다')
    expect(toggleHighlight(on.text, 2, 5).text).toBe('매출이 늘었다')
  })
  it('여러 줄은 줄마다 칠한다', () => expect(toggleHighlight('가나\n\n다라', 0, 6).text).toBe('==가나==\n\n==다라=='))
  it('표시를 조각으로 나눈다', () => {
    expect(segments('a ==b== c')).toEqual([{ text: 'a ', mark: false }, { text: 'b', mark: true }, { text: ' c', mark: false }])
    expect(stripMarks('a ==b== c')).toBe('a b c')
    expect(segments('x == y')).toEqual([{ text: 'x == y', mark: false }])
  })
  it('선택이 걸친 줄을 지운다', () => {
    expect(deleteLines('1\n22\n333', 3, 3).text).toBe('1\n333')
    expect(deleteLines('1\n22\n333', 0, 3).text).toBe('333')
    expect(deleteLines('1\n22\n333', 6, 6).text).toBe('1\n22')
  })
  it('끊긴 줄만 잇는다', () => {
    const broken = '회사는 올해 상반기 매출이 지난해 같은 기간보다\n크게 늘었다고 밝혔다.\n▲ 항목 하나\n새 문단'
    expect(joinBrokenLines(broken)).toBe('회사는 올해 상반기 매출이 지난해 같은 기간보다 크게 늘었다고 밝혔다.\n▲ 항목 하나\n새 문단')
  })
  it('빈 줄 정리와 모두 바꾸기', () => {
    expect(tidyBlankLines('a  \n\n\n\nb\n\n')).toBe('a\n\nb')
    expect(replaceAll('a.a.a', '.', '-')).toEqual({ text: 'a-a-a', count: 2 })
  })
})

const article = {
  id: '1', body: '==핵심== <script>alert(1)</script>',
  fields: { title: '제목 "<b>"', outlet: '매체', reporter: '홍길동', publishedAt: '2026-11-29 09:00', modifiedAt: '', url: 'javascript:alert(1)' },
}

describe('기사 내보내기', () => {
  it('HTML은 모두 이스케이프하고 위험한 링크는 만들지 않는다', () => {
    const html = articlesHtml([article])
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<a href')
    expect(html).toContain('<mark')
  })
  it('일반 텍스트에는 표시 기호를 남기지 않는다', () => expect(articlesText([article])).toContain('핵심 <script>'))
  it('Word 문서를 만든다', async () => {
    const { Packer } = await import('docx')
    expect((await Packer.toBuffer(await buildArticlesDocx([article, { ...article, id: '2' }]))).subarray(0, 2).toString()).toBe('PK')
  })
})

describe('백업', () => {
  const report = {
    id: '5f0c8a2e-6a3e-4b0e-9a57-1b2c3d4e5f60', roundLabel: 'r', confirmedAt: '2026-11-29T00:00:00.000Z', version: 1, keywords: [], org: '홍보팀',
    items: [{ order: 1, title: 't', outlet: 'o', url: 'https://example.com/1', publishedAt: '', decision: 'followup' as const }],
  }
  it('내려받은 파일을 그대로 다시 읽는다', () => expect(parseBackup(buildBackup([report], [])).reports).toEqual([report]))
  it('javascript 링크가 든 파일은 거부', () => {
    const bad = { ...report, items: [{ ...report.items[0], url: 'javascript:alert(1)' }] }
    expect(() => parseBackup(buildBackup([bad], []))).toThrow()
  })
  it('다른 파일은 거부', () => expect(() => parseBackup('{"a":1}')).toThrow())
})

describe('정시 기준 범위', () => {
  it('지난 가장 가까운 정시, 아직이면 어제', () => {
    const now = new Date(2026, 10, 29, 12, 0)
    expect(latestClock(now, 9)).toEqual(new Date(2026, 10, 29, 9, 0))
    expect(latestClock(now, 17)).toEqual(new Date(2026, 10, 28, 17, 0))
  })
})
