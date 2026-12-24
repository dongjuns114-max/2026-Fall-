// 등록한 RSS 피드에서 수집한다. 가져오기는 서버(/api/collect)가, 키워드·시간 필터는 여기서 한다.
import type { Article, Feed } from '../types'
import { postApi } from '../lib/api'
import type { ArticleSource, CollectParams } from './source'

export interface FeedResult {
  id: string
  name: string
  ok: boolean
  error?: string
  searched?: boolean // 검색어로 찾은 결과(네이버). 본문에서 일치했을 수 있어 포함 키워드를 다시 거르지 않는다.
  dateOnly?: boolean // 접수일만 있는 자료(DART). 날짜 단위로 거른다.
  truncated?: boolean
  staleAt?: string // 연결 실패로 전에 받아 둔 결과를 보여 줄 때의 수신 시각
  items: { title: string; url: string; publishedAt: string; summary: string; outlet?: string }[]
}

// 같은 URL은 같은 id가 되게 한다(선택·판단 상태가 재수집 후에도 유지된다).
export function articleId(url: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x1000193
  for (let i = 0; i < url.length; i++) {
    h1 = Math.imul(h1 ^ url.charCodeAt(i), 0x01000193)
    h2 = Math.imul(h2 ^ url.charCodeAt(i), 0x5bd1e995)
  }
  return `r${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`
}

// 한국 날짜(YYYYMMDD)
export const kstDay = (d: Date | number) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }).replaceAll('-', '')

export function filterFeedResults(results: FeedResult[], { keywords, excludeKeywords, start, end }: CollectParams) {
  const seen = new Set<string>()
  const articles: Article[] = []
  const notices: string[] = []
  const failed: string[] = []
  const partial: string[] = []
  for (const feed of results) {
    if (!feed.ok) {
      failed.push(feed.name)
      notices.push(`${feed.name}: 수집 실패 (${feed.error})`)
      continue
    }
    // 피드는 최근 글만 담는다. 가장 오래된 글이 시작 시각보다 새것이면 그 사이가 빠졌을 수 있다.
    const oldest = feed.items.reduce<number>((m, i) => Math.min(m, Date.parse(i.publishedAt)), Infinity)
    if (feed.truncated) partial.push(feed.name)
    if (feed.staleAt) notices.push(`: 지금 연결되지 않아 ${new Date(feed.staleAt).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' })}에 받아 둔 결과를 보여 줍니다.`)
    if (feed.truncated) notices.push(`${feed.name}: 결과가 많아 일부만 가져왔습니다. 기간이나 유형을 좁혀 주세요.`)
    if (!feed.dateOnly && feed.items.length && oldest > start.getTime()) notices.push(`${feed.name}: 피드에 남은 기간이 수집 범위보다 짧아 일부가 빠졌을 수 있습니다.`)
    for (const i of feed.items) {
      const at = Date.parse(i.publishedAt)
      if (feed.dateOnly ? kstDay(at) < kstDay(start) || kstDay(at) > kstDay(end) : at < start.getTime() || at > end.getTime()) continue
      const hay = `${i.title} ${i.summary} ${feed.dateOnly ? i.outlet : ''}`.toLowerCase()
      if (!feed.searched && keywords.length && !keywords.some((k) => hay.includes(k.toLowerCase()))) continue
      if (excludeKeywords.some((k) => hay.includes(k.toLowerCase()))) continue
      const id = articleId(i.url)
      if (seen.has(id)) continue
      seen.add(id)
      articles.push({
        id, title: i.title, outlet: i.outlet ?? feed.name, publishedAt: i.publishedAt, url: i.url, summary: i.summary,
        ...(feed.searched ? { via: 'naver' as const } : {}),
        ...(feed.dateOnly ? { via: 'dart' as const } : {}),
      })
    }
  }
  return { articles, notices, failed, partial }
}

export function rssSource(feeds: Feed[], dartType = ''): ArticleSource {
  return {
    name: 'RSS',
    async collect(params) {
      const { results } = await postApi<{ results: FeedResult[] }>('/api/collect', {
        feeds: feeds.map(({ id, name, url }) => ({ id, name, url })),
        keywords: params.keywords.slice(0, 5),
        // 회사를 지정하지 않은 DART 검색은 3개월까지만 된다.
        ...(feeds.some((f) => f.url === 'dart:list')
          ? { from: kstDay(Math.max(params.start.getTime(), params.end.getTime() - 89 * 86400_000)), to: kstDay(params.end), ...(dartType ? { dartType } : {}) }
          : {}),
      })
      if (results.every((r) => !r.ok)) throw new Error(results.map((r) => `${r.name}: ${r.error}`).join(' / '))
      const { articles, notices, failed, partial } = filterFeedResults(results, params)
      if (params.keywords.length > 5 && results.some((r) => r.searched)) notices.push('네이버 검색은 앞의 키워드 5개만 사용했습니다.')
      return { articles, truncated: false, isDemo: false, notices, failed, partial }
    },
  }
}
