import { describe, expect, it } from 'vitest'
import { buildExportRows, formatDate } from './export'
import type { Report } from '../types'

const at = (h: number) => new Date(2026, 9, 25, h, 5).toISOString() // 이 기기 시간대 기준
const item = (order: number, title: string) => ({ order, title, outlet: 'X', url: `https://x/${title}`, publishedAt: at(9) })
const rep = (id: string, confirmedAt: string, items: ReturnType<typeof item>[], extra: Partial<Report> = {}): Report => ({
  id, roundLabel: id, confirmedAt, version: 1, keywords: [], items, ...extra,
})

describe('엑셀 내보내기 행', () => {
  it('제목·URL·날짜 3칸, 날짜는 YYYY-MM-DD HH:mm', () => {
    expect(buildExportRows([rep('a', '2026-10-25T01:00:00Z', [item(1, '가')])])).toEqual([['가', 'https://x/가', '2026-10-25 09:05']])
    expect(formatDate('이상한값')).toBe('')
  })
  it('보고 안에서는 저장된 순서, 보고끼리는 확정 시각 순', () => {
    const rows = buildExportRows([
      rep('late', '2026-10-25T05:00:00Z', [item(1, 'C')]),
      rep('early', '2026-10-25T01:00:00Z', [item(2, 'B'), item(1, 'A')]),
    ])
    expect(rows.map((r) => r[0])).toEqual(['A', 'B', 'C'])
  })
  it('수정본이 있으면 원본의 기사는 중복으로 내보내지 않는다', () => {
    const rows = buildExportRows([
      rep('v1', '2026-10-25T01:00:00Z', [item(1, 'A'), item(2, 'B')]),
      rep('v2', '2026-10-25T02:00:00Z', [item(1, 'B')], { baseId: 'v1', version: 2 }),
    ])
    expect(rows.map((r) => r[0])).toEqual(['B'])
  })
})
