import type { Report } from '../types'
import { scoped } from './scope'

// 초기 버전은 이 기기의 브라우저(localStorage)에만 저장한다. 기사 전문은 저장하지 않는다.
// 서버 저장으로 바꿀 때는 이 파일의 함수 시그니처만 유지하면 화면 코드를 고치지 않아도 된다.
const key = () => scoped('brieflist.reports.v1')

export class StorageError extends Error {}

export function loadReports(): Report[] {
  try {
    const raw = localStorage.getItem(key())
    return raw ? (JSON.parse(raw) as Report[]) : []
  } catch {
    throw new StorageError('저장된 보고를 읽지 못했습니다.')
  }
}

// 같은 id를 다시 저장해도 중복으로 쌓이지 않는다(저장·확정 버튼 반복 클릭 대비).
export function saveReport(report: Report): Report[] {
  const all = loadReports()
  if (all.some((r) => r.id === report.id)) return all
  const next = [...all, report]
  try {
    localStorage.setItem(key(), JSON.stringify(next))
  } catch {
    throw new StorageError('저장 공간이 부족하거나 저장이 차단됐습니다.')
  }
  return next
}

export function clearReports(): void {
  localStorage.removeItem(key())
}
