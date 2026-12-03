import { describe, expect, it } from 'vitest'
import type { Collection, Report } from '../types'
import { nextVersion, pickReports, sinceStart } from './ranges'
import { buildExportRows } from './export'
import { normalizeUrl } from './dedupe'
import { normalizeDate } from './cleanPaste'
import { buildBackup, parseBackup } from './backup'

const report = (over: Partial<Report>): Report => ({
  id: crypto.randomUUID(), roundLabel: '회차', confirmedAt: '2026-12-01T01:00:00.000Z', version: 1, keywords: [], items: [], ...over,
})
const collection = (over: Partial<Collection>): Collection => ({
  kind: 'news', from: '2026-11-30T08:00:00.000Z', to: '2026-12-01T00:00:00.000Z', keywords: [], sources: ['가상일보'], failed: [], partial: [], ...over,
})
const item = (title: string) => ({ order: 1, title, outlet: '가상일보', url: 'https://example.com/a', publishedAt: '2026-12-01T00:00:00.000Z' })

describe('직전 보고 이후', () => {
  it('확정 시각이 아니라 수집 종료 시각부터 본다', () => {
    expect(sinceStart([report({ collections: [collection({})] })], 'news')?.toISOString()).toBe('2026-12-01T00:00:00.000Z')
  })
  it('실패한 소스가 있으면 기준을 옮기지 않는다', () => {
    expect(sinceStart([report({ collections: [collection({ failed: ['가상일보'] })] })], 'news')?.toISOString()).toBe('2026-11-30T08:00:00.000Z')
  })
  it('다른 탭의 수집은 기준이 되지 않고, 기록 없는 예전 보고는 확정 시각을 쓴다', () => {
    expect(sinceStart([report({ collections: [collection({ kind: 'press' })] })], 'news')).toBeNull()
    expect(sinceStart([report({})], 'news')?.toISOString()).toBe('2026-12-01T01:00:00.000Z')
  })
})

describe('수정본', () => {
  const root = report({ items: [item('원본')] })
  const a = report({ baseId: root.id, version: 2, confirmedAt: '2026-12-01T02:00:00.000Z', items: [item('먼저')] })
  const b = report({ baseId: root.id, version: 2, confirmedAt: '2026-12-01T03:00:00.000Z', items: [item('나중')] })
  it('원본에서 다시 만들어도 번호가 겹치지 않는다', () => {
    expect(nextVersion([root, a], root)).toBe(3)
  })
  it('번호가 겹친 예전 자료는 나중에 확정한 것을 고른다', () => {
    expect(pickReports([root, a, b], { mode: 'last', rounds: 1 }, new Date())[0].id).toBe(b.id)
    expect(buildExportRows([root, a, b])[0]).toContain('나중')
  })
})

describe('중복 주소와 날짜', () => {
  it('인코딩된 & 가 든 주소를 다른 주소로 본다', () => {
    expect(normalizeUrl('https://example.com/read?id=1%26z%3D2')).not.toBe(normalizeUrl('https://example.com/read?id=1&z=2'))
  })
  it('없는 날짜는 비운다', () => {
    expect(normalizeDate('2026.02.31 09:00')).toBe('')
    expect(normalizeDate('2028.02.29 09:00')).toBe('2028-02-29 09:00')
  })
})

describe('백업', () => {
  it('수집 범위가 백업을 거쳐도 남는다', () => {
    const r = report({ collections: [collection({})] })
    expect(parseBackup(buildBackup([r], [])).reports[0].collections).toEqual(r.collections)
  })
})
