// 네이버 뉴스 검색(NAVER API HUB). 키는 서버 환경 변수에만 둔다.
// 문서: https://api.ncloud-docs.com/docs/naver-api-hub-search-news
import { parseDate, plainText, type FeedItem } from './rss.js'

const ENDPOINT = 'https://naverapihub.apigw.ntruss.com/search/v1/news'

// 응답에는 매체 이름이 없어 원문 주소의 도메인으로 표시한다. 자주 보이는 곳만 이름을 붙인다.
const OUTLETS: Record<string, string> = {
  'yna.co.kr': '연합뉴스', 'hankyung.com': '한국경제', 'mk.co.kr': '매일경제', 'chosun.com': '조선일보', 'joongang.co.kr': '중앙일보',
  'donga.com': '동아일보', 'hani.co.kr': '한겨레', 'khan.co.kr': '경향신문', 'sedaily.com': '서울경제', 'mt.co.kr': '머니투데이',
  'edaily.co.kr': '이데일리', 'newsis.com': '뉴시스', 'news1.kr': '뉴스1', 'fnnews.com': '파이낸셜뉴스', 'asiae.co.kr': '아시아경제',
}

export function outletOf(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^(www|news|biz|m)\./, '')
    return OUTLETS[host] ?? Object.entries(OUTLETS).find(([d]) => host.endsWith(`.${d}`))?.[1] ?? host
  } catch {
    return '네이버 뉴스'
  }
}

export type NaverItem = FeedItem & { outlet: string }

export function parseNaver(json: unknown): NaverItem[] {
  const items = (json as { items?: Record<string, string>[] } | null)?.items
  if (!Array.isArray(items)) throw new Error('네이버 응답 형식이 예상과 다릅니다.')
  return items.flatMap((i) => {
    const url = i.originallink || i.link
    const title = plainText(i.title)
    const publishedAt = parseDate(i.pubDate ?? '')
    if (!title || !/^https?:\/\//.test(url ?? '') || !publishedAt) return []
    return [{ title, url, publishedAt, summary: plainText(i.description).slice(0, 300), outlet: outletOf(url) }]
  })
}

export async function searchNaver(query: string, id: string, secret: string, doFetch: typeof fetch = fetch): Promise<NaverItem[]> {
  const url = `${ENDPOINT}?${new URLSearchParams({ query, display: '100', sort: 'date', format: 'json' })}`
  const res = await doFetch(url, {
    headers: { 'X-NCP-APIGW-API-KEY-ID': id, 'X-NCP-APIGW-API-KEY': secret },
    signal: AbortSignal.timeout(8000),
  })
  if (res.status === 401 || res.status === 403) throw new Error('네이버 API 키 또는 이용 신청 상태를 확인해 주세요.')
  if (res.status === 429) throw new Error('네이버 호출 한도를 넘었습니다.')
  if (!res.ok) throw new Error(`네이버 서버가 ${res.status} 응답을 보냈습니다.`)
  return parseNaver(await res.json())
}
