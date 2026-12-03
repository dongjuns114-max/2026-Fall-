import type { ReportItem } from '../types'
import { DEFAULT_COPY, itemDate, type FieldSet } from './fields'

type CopyItem = Pick<ReportItem, 'title' | 'outlet' | 'url'> & { publishedAt?: string; via?: string }

// 보고용 복사 형식. 기본(제목·매체·URL)은 "제목 - 매체" 줄 + URL 줄이고, 기사 사이는 빈 줄 하나다.
// 날짜를 고르면 첫 줄 끝에 (YYYY-MM-DD HH:mm)로 붙는다. 번호·요약·본문은 넣지 않는다.
export function formatBriefing(items: CopyItem[], fields: FieldSet = DEFAULT_COPY, title = ''): string {
  const body = items
    .map((a) => {
      let head = [fields.title && a.title.trim(), fields.outlet && a.outlet.trim()].filter(Boolean).join(' - ')
      const date = fields.date ? itemDate(a) : ''
      if (date) head = head ? `${head} (${date})` : date
      return [head, fields.url && a.url.trim()].filter(Boolean).join('\n')
    })
    .filter(Boolean)
    .join('\n\n')
  // 보고 제목이 있으면 맨 위에 자동으로 붙는다.
  return title.trim() ? `${title.trim()}\n\n${body}` : body
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // clipboard API가 막힌 환경(http 등)을 위한 대체 경로
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
}
