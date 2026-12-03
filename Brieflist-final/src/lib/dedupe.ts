import type { Article, DupMatch, Report } from '../types'

const TRACKING = /^(utm_.*|fbclid|gclid|igshid|mc_cid|mc_eid|ref|referrer|cmpid|from|ocid|spm)$/i

// 같은 기사를 가리키는 서로 다른 URL 표현을 같은 키로 맞춘다.
// 기사 식별에 쓰이는 일반 파라미터(oid, aid, id 등)는 지우지 않는다.
export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw.trim())
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '')
    const params = [...u.searchParams.entries()]
      .filter(([k]) => !TRACKING.test(k))
      .sort(([a], [b]) => a.localeCompare(b))
    // 다시 인코딩한다. 값 안의 & 나 = 때문에 다른 주소가 같아지면 안 된다.
    const qs = new URLSearchParams(params).toString()
    const path = u.pathname.replace(/\/+$/, '') || '/'
    return `${host}${path}${qs ? `?${qs}` : ''}`
  } catch {
    return raw.trim()
  }
}

function titleTokens(title: string): Set<string> {
  const cleaned = title
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ') // [단독], (종합) 같은 꼬리표
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  const out = new Set<string>()
  for (const word of cleaned.split(/\s+/).filter(Boolean)) {
    if (word.length === 1) out.add(word)
    for (let i = 0; i < word.length - 1; i++) out.add(word.slice(i, i + 2)) // 글자 2-gram
  }
  return out
}

export function titleSimilarity(a: string, b: string): number {
  const x = titleTokens(a)
  const y = titleTokens(b)
  if (!x.size || !y.size) return 0
  let inter = 0
  for (const t of x) if (y.has(t)) inter++
  return inter / (x.size + y.size - inter)
}

export const SIMILAR_THRESHOLD = 0.45

interface Ref {
  title: string
  outlet: string
  url: string
  publishedAt: string
  source: 'current' | 'archive'
  roundLabel?: string
  order?: number
}

// 동일(같은 정규화 URL) → 유사 후보(제목 유사도) 순으로 판정. 자동 삭제는 하지 않는다.
export function findMatches(target: Article, refs: Ref[]): DupMatch[] {
  const key = normalizeUrl(target.url)
  const found: DupMatch[] = []
  for (const r of refs) {
    if (normalizeUrl(r.url) === key) {
      found.push({ kind: 'same', score: 1, with: r })
      continue
    }
    const score = titleSimilarity(target.title, r.title)
    if (score >= SIMILAR_THRESHOLD) found.push({ kind: 'similar', score, with: r })
  }
  return found.sort((a, b) => (a.kind === b.kind ? b.score - a.score : a.kind === 'same' ? -1 : 1))
}

export function refsFromReports(reports: Report[]): Ref[] {
  return reports.flatMap((r) =>
    r.items.map((i) => ({ ...i, source: 'archive' as const, roundLabel: r.roundLabel, order: i.order })),
  )
}
