// 보고용 복사와 엑셀 내보내기에서 고를 수 있는 필드. 선택 값은 이 기기의 브라우저에만 저장한다.
export type FieldKey = 'title' | 'outlet' | 'url' | 'date'
export type FieldSet = Record<FieldKey, boolean>

export const FIELD_ORDER: FieldKey[] = ['title', 'outlet', 'url', 'date']
export const FIELD_LABEL: Record<FieldKey, string> = { title: '제목', outlet: '매체', url: 'URL', date: '날짜' }

// 기본값: 보고용 복사는 기존 형식("제목 - 매체" + URL), 엑셀은 제목·URL·날짜.
export const DEFAULT_COPY: FieldSet = { title: true, outlet: true, url: true, date: false }
export const DEFAULT_EXPORT: FieldSet = { title: true, outlet: false, url: true, date: true }

const pad = (n: number) => String(n).padStart(2, '0')

// 기사 발행 시각을 "YYYY-MM-DD HH:mm"(이 기기의 시간대)로 바꾼다. 해석할 수 없으면 빈칸.
export function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// DART 공시는 접수일만 있어 날짜만 보여 준다.
export const itemDate = (i: { publishedAt?: string; via?: string }) =>
  !i.publishedAt ? '' : i.via === 'dart' ? formatDate(i.publishedAt).slice(0, 10) : formatDate(i.publishedAt)

export const selected = (s: FieldSet): FieldKey[] => FIELD_ORDER.filter((k) => s[k])

// 마지막 하나를 끄면 아무것도 복사되지 않으므로 최소 한 개는 남긴다.
import { scoped } from './scope'

export function toggleField(s: FieldSet, k: FieldKey): FieldSet {
  if (s[k] && selected(s).length === 1) return s
  return { ...s, [k]: !s[k] }
}

export function loadFields(key: string, fallback: FieldSet): FieldSet {
  try {
    const raw = localStorage.getItem(scoped(key))
    if (!raw) return fallback
    const p = JSON.parse(raw) as Partial<FieldSet>
    const next = { ...fallback, ...Object.fromEntries(FIELD_ORDER.filter((k) => typeof p[k] === 'boolean').map((k) => [k, p[k]])) } as FieldSet
    return selected(next).length ? next : fallback
  } catch {
    return fallback
  }
}

export function saveFields(key: string, s: FieldSet): void {
  try {
    localStorage.setItem(scoped(key), JSON.stringify(s))
  } catch {
    // 저장이 막혀 있어도 선택 자체는 이번 화면에서 그대로 쓸 수 있다.
  }
}
