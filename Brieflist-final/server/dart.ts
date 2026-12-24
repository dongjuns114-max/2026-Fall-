// DART 전자공시 검색(OpenDART). 키는 서버 환경 변수에만 둔다.
// 문서: https://opendart.fss.or.kr/guide/detail.do?apiGrpCd=DS001&apiId=2019001
import type { FeedItem } from './rss.js'

const ENDPOINT = 'https://opendart.fss.or.kr/api/list.json'
const VIEWER = 'https://dart.fss.or.kr/dsaf001/main.do?rcpNo='
const PAGE = 100
const MAX_PAGES = 70 // 최대 7,000건. 연말 1주 공시가 3,000건을 넘는다.
const PARALLEL = 5

export interface DartQuery {
  from: string // YYYYMMDD
  to: string
  type?: string // 공시유형 A~J
}

export type DartItem = FeedItem & { outlet: string }

interface Row {
  corp_name?: string
  report_nm?: string
  rcept_no?: string
  rcept_dt?: string
}

const MESSAGES: Record<string, string> = {
  '010': '등록되지 않은 DART 인증키입니다.',
  '011': '사용할 수 없는 DART 인증키입니다.',
  '012': 'DART가 허용하지 않은 IP입니다.',
  '020': 'DART 호출 한도를 넘었습니다.',
  '800': 'DART가 점검 중입니다.',
  '901': 'DART 인증키의 사용 기간이 만료됐습니다.',
}

// 접수일만 제공되므로 그날 0시(한국 시간)로 둔다.
export function parseDartRows(rows: Row[]): DartItem[] {
  return rows.flatMap((r) => {
    const d = /^(\d{4})(\d{2})(\d{2})$/.exec(r.rcept_dt ?? '')
    if (!d || !/^\d{14}$/.test(r.rcept_no ?? '') || !r.report_nm || !r.corp_name) return []
    return [{
      title: r.report_nm.replace(/\s+/g, ' ').trim(),
      outlet: r.corp_name.trim(),
      url: `${VIEWER}${r.rcept_no}`,
      publishedAt: new Date(`${d[1]}-${d[2]}-${d[3]}T00:00:00+09:00`).toISOString(),
      summary: '',
    }]
  })
}

export async function searchDart({ from, to, type }: DartQuery, key: string, doFetch: typeof fetch = fetch) {
  const readPage = async (page: number) => {
    const params = new URLSearchParams({ crtfc_key: key, bgn_de: from, end_de: to, page_no: String(page), page_count: String(PAGE) })
    if (type) params.set('pblntf_ty', type)
    let json: { status?: string; message?: string; total_page?: number; list?: Row[] }
    try {
      const res = await doFetch(`${ENDPOINT}?${params}`, { signal: AbortSignal.timeout(8000) })
      if (!res.ok) throw new Error(`DART 서버가 ${res.status} 응답을 보냈습니다.`)
      json = (await res.json()) as typeof json
    } catch (e) {
      // 오류 문구에 인증키가 든 주소가 섞여 나가지 않게 한다.
      throw new Error(e instanceof Error && e.message.startsWith('DART') ? e.message : 'DART에 연결하지 못했습니다.')
    }
    if (json.status === '013') return { rows: [], pages: 0 } // 조회된 자료 없음
    if (json.status !== '000') throw new Error(MESSAGES[json.status ?? ''] ?? `DART 오류 (${json.status})`)
    return { rows: json.list ?? [], pages: json.total_page ?? 1 }
  }

  // 첫 쪽에서 전체 쪽수를 확인한 뒤 나머지는 몇 쪽씩 함께 읽는다.
  const first = await readPage(1)
  const items = parseDartRows(first.rows)
  const last = Math.min(first.pages, MAX_PAGES)
  for (let page = 2; page <= last; page += PARALLEL) {
    const batch = Array.from({ length: Math.min(PARALLEL, last - page + 1) }, (_, i) => readPage(page + i))
    for (const { rows } of await Promise.all(batch)) items.push(...parseDartRows(rows))
  }
  return { items, truncated: first.pages > MAX_PAGES }
}
