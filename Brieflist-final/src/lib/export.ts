import writeXlsxFile from 'write-excel-file/browser'
import type { Report } from '../types'
import { latestByRoot } from './ranges'
import { DEFAULT_EXPORT, FIELD_LABEL, formatDate, itemDate, selected, type FieldKey, type FieldSet } from './fields'

export { formatDate }

const pad = (n: number) => String(n).padStart(2, '0')

// 열 순서는 항상 제목, 매체, URL, 날짜 중 고른 것만 이 순서로 나온다. (헤더 이름은 URL 열만 "기사 URL")
const HEADER: Record<FieldKey, string> = { title: FIELD_LABEL.title, outlet: FIELD_LABEL.outlet, url: '기사 URL', date: FIELD_LABEL.date }
const WIDTH: Record<FieldKey, number> = { title: 60, outlet: 18, url: 60, date: 18 }

export const exportHeader = (fields: FieldSet = DEFAULT_EXPORT) => selected(fields).map((k) => HEADER[k])

// 수정본이 있으면 같은 기사가 원본과 수정본에 중복으로 나오므로, 회차마다 최신 버전만 내보낸다.
// 순서는 확정 시각(오래된 것부터), 같은 보고 안에서는 저장된 기사 순서를 따른다.
export function buildExportRows(reports: Report[], fields: FieldSet = DEFAULT_EXPORT): string[][] {
  const cols = selected(fields)
  return latestByRoot(reports)
    .sort((a, b) => a.confirmedAt.localeCompare(b.confirmedAt))
    .flatMap((r) =>
      [...r.items].sort((a, b) => a.order - b.order).map((i) =>
        cols.map((k) => (k === 'title' ? i.title : k === 'outlet' ? i.outlet : k === 'url' ? i.url : itemDate(i))),
      ),
    )
}

export async function downloadArchiveXlsx(reports: Report[], fields: FieldSet = DEFAULT_EXPORT): Promise<number> {
  const rows = buildExportRows(reports, fields)
  if (!rows.length) throw new Error('내보낼 기사가 없습니다.')
  // 모든 칸을 문자열로 쓴다. 문자열 칸은 엑셀에서 수식으로 실행되지 않는다(제목이 = 로 시작해도 안전).
  const header = exportHeader(fields).map((value) => ({ value, fontWeight: 'bold' as const }))
  const d = new Date()
  const name = `brieflist-archive-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.xlsx`
  await writeXlsxFile([header, ...rows], { columns: selected(fields).map((k) => ({ width: WIDTH[k] })) }).toFile(name)
  return rows.length
}
