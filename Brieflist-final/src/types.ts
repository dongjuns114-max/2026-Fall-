// 서버에 저장해도 되는 최소 기사 정보(제목·매체·링크·시각). 기사 본문은 포함하지 않는다.
export interface Article {
  id: string
  title: string
  outlet: string
  publishedAt: string // ISO 8601
  url: string
  summary?: string // RSS가 제공한 짧은 설명. 화면 표시와 요청문 복사에만 쓰고 저장하지 않는다.
  note?: string // 담당자 메모
  via?: 'naver' | 'dart' // 네이버 결과는 AI 요청문에서 제외. DART 공시는 접수일만 있다.
}

export interface ReportItem {
  order: number // 1부터
  title: string
  outlet: string
  url: string
  publishedAt: string
  note?: string
  via?: 'naver' | 'dart'
  decision?: SimilarDecision // 중복 후보에 대해 담당자가 고른 판단
}

export type CollectKind = 'news' | 'press' | 'filing' | 'watch'

// 보고를 만들 때 무엇을 어디까지 수집했는지. "직전 보고 이후"의 기준이 된다.
export interface Collection {
  kind: CollectKind
  from: string // ISO. 겹침 수집을 포함한 시작 시각
  to: string
  keywords: string[]
  sources: string[]
  failed: string[] // 수집에 실패한 소스. 있으면 기준 시각을 앞으로 옮기지 않는다.
  partial: string[] // 건수 제한으로 일부만 가져온 소스
}

// 확정된 보고. 수정하면 원본은 그대로 두고 version을 올린 새 보고를 만든다.
export interface Report {
  id: string
  roundLabel: string // 예: "10/25 09시 회차"
  confirmedAt: string
  version: number
  baseId?: string // 수정본이면 원본 보고 id
  keywords: string[]
  items: ReportItem[]
  overview?: string // 총평
  org?: string // 보고서에 표시할 회사·부서
  author?: string
  collections?: Collection[]
}

export interface Feed {
  id: string
  name: string
  url: string
  enabled: boolean
}

export type SimilarDecision = 'exclude' | 'representative' | 'followup' | 'separate'

export type DupKind = 'same' | 'similar'

export interface DupMatch {
  kind: DupKind
  score: number
  with: {
    title: string
    outlet: string
    url: string
    publishedAt: string
    source: 'current' | 'archive'
    roundLabel?: string
    order?: number
  }
}
